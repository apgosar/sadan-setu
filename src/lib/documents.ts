import crypto from 'crypto'
import { audit } from '@/lib/audit'
import type { Permission } from '@/lib/authz'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { isRecordKind, RECORD_KINDS } from '@/lib/record-kinds'
import { REDEV_STEPS } from '@/lib/redev/steps'
import { findRecord } from '@/lib/records'
import { DOCUMENT_KINDS } from '@/lib/status'
import { deleteFile, downloadFile, uploadFile } from '@/lib/storage'

/**
 * Scanned documents of a unit (share certificate, agreements, rent agreement, police verification ...). A document
 * belongs to the unit, and may also be attached to one of its records (entityType = the record kind of
 * lib/record-kinds.ts, entityId = the record), so a share certificate's scan sits on that certificate. Files live in
 * the storage bucket under the society's own folder; the database keeps what they are. Downloads go through the
 * society-scoped lookup, so a file of another society cannot be fetched by guessing its id.
 */
export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024

/** The file types the app stores, with the extension each is saved under. */
export const ALLOWED: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
}

/** Checks the first bytes, so a renamed file is not stored under a type it is not. */
export function sniff(buffer: Buffer): string | null {
  if (buffer.subarray(0, 4).toString('latin1') === '%PDF') return 'application/pdf'
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg'
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  if (buffer.subarray(4, 12).toString('latin1').startsWith('ftyphei') || buffer.subarray(4, 12).toString('latin1').startsWith('ftypmif')) return 'image/heic'
  return null
}

/** The uploaded file from the form, checked: present, not too large, really a PDF or a photo; and its kind and title. */
async function checkedUpload(form: FormData) {
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) throw fail('invalid', 'Choose a file to upload')
  if (file.size > MAX_DOCUMENT_BYTES) throw fail('invalid', 'The file is larger than 15 MB. Scan at a lower resolution')
  const kind = String(form.get('kind') ?? 'OTHER')
  if (!DOCUMENT_KINDS.some((k) => k.value === kind)) throw fail('invalid', 'Choose what kind of document this is')
  const title = String(form.get('title') ?? '').trim().slice(0, 120) || (kind === 'OTHER' ? '' : DOCUMENT_KINDS.find((k) => k.value === kind)!.label)
  if (!title) throw fail('invalid', 'Say what this document is in the title')
  const buffer = Buffer.from(await file.arrayBuffer())
  const mimeType = sniff(buffer)
  if (!mimeType || !ALLOWED[mimeType]) throw fail('invalid', 'Upload a PDF or a photo (JPG, PNG, WebP or HEIC)')
  return { buffer, mimeType, kind, title, originalName: file.name.slice(0, 200) }
}

/** Stores the file under the folder and records it. */
async function store(db: SocietyDb, actor: { societyId: string; userId: string }, folder: string, upload: Awaited<ReturnType<typeof checkedUpload>>, owner: { unitId: string | null; entityType: string | null; entityId: string | null }) {
  const fileName = `${crypto.randomUUID()}.${ALLOWED[upload.mimeType]}`
  await uploadFile({ buffer: upload.buffer, mimeType: upload.mimeType, folder, fileName })
  return db.document.create({
    data: {
      societyId: actor.societyId, ...owner, kind: upload.kind, title: upload.title,
      storageKey: `${folder}/${fileName}`, fileName: upload.originalName || fileName, mimeType: upload.mimeType, sizeBytes: upload.buffer.length, uploadedById: actor.userId,
    },
  })
}

export async function saveDocument(db: SocietyDb, actor: { societyId: string; userId: string }, unitId: string, form: FormData) {
  const unit = await db.unit.findUnique({ where: { id: unitId }, select: { id: true } })
  if (!unit) throw fail('notFound', 'Unit not found')
  const upload = await checkedUpload(form)
  const { entityType, entityId } = await attachTarget(db, unitId, String(form.get('entityType') ?? ''), String(form.get('entityId') ?? ''))
  const { kind, title } = upload
  const doc = await store(db, actor, `societies/${actor.societyId}/units/${unitId}`, upload, { unitId, entityType, entityId })
  // A copy of a chain agreement is now on file
  if (entityType === 'chain' && entityId) await db.chainAgreement.update({ where: { id: entityId }, data: { hasCopy: true } })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'document', entityId: doc.id, action: 'uploaded', newValues: { unitId, kind, title, entityType, entityId } })
  return doc
}

/** The record a document is attached to: one of this unit's records, or none (the unit itself). */
async function attachTarget(db: SocietyDb, unitId: string, entityType: string, entityId: string) {
  if (!entityType && !entityId) return { entityType: null, entityId: null }
  if (!isRecordKind(entityType) || !entityId) throw fail('invalid', 'Choose which record the document belongs to')
  const record = await findRecord(db, entityType, entityId)
  if (!record || record.unitId !== unitId) throw fail('invalid', `That ${RECORD_KINDS[entityType].singular} is not on this unit`)
  return { entityType, entityId }
}

/**
 * Things other than a unit's records that papers are attached to: who may add and remove them, where the files go, and
 * whether the thing exists in this society.
 */
export const ATTACHABLE = {
  proposal: { permission: 'redevelopment', folder: 'redevelopment', name: 'Proposal', exists: (db: SocietyDb, id: string) => db.redevProposal.count({ where: { id } }) },
  meeting: { permission: 'office', folder: 'meetings', name: 'Meeting', exists: (db: SocietyDb, id: string) => db.meeting.count({ where: { id } }) },
  letter: { permission: 'office', folder: 'letters', name: 'Letter', exists: (db: SocietyDb, id: string) => db.letter.count({ where: { id } }) },
  redevStep: { permission: 'redevelopment', folder: 'redevelopment', name: 'Step', exists: async (_db: SocietyDb, id: string) => (REDEV_STEPS.some((s) => s.key === id) ? 1 : 0) },
  redevConsent: { permission: 'redevelopment', folder: 'redevelopment', name: 'Unit', exists: (db: SocietyDb, id: string) => db.unit.count({ where: { id } }) },
  notice: { permission: 'office', folder: 'notices', name: 'Notice', exists: (db: SocietyDb, id: string) => db.notice.count({ where: { id } }) },
  complaint: { permission: 'office', folder: 'complaints', name: 'Complaint', exists: (db: SocietyDb, id: string) => db.complaint.count({ where: { id } }) },
  voucher: { permission: 'accounts', folder: 'vouchers', name: 'Voucher', exists: (db: SocietyDb, id: string) => db.voucher.count({ where: { id } }) },
  auditPoint: { permission: 'audit', folder: 'audit', name: 'Audit point', exists: (db: SocietyDb, id: string) => db.auditPoint.count({ where: { id } }) },
  deadline: { permission: 'office', folder: 'deadlines', name: 'Deadline', exists: (db: SocietyDb, id: string) => db.deadline.count({ where: { id } }) },
} as const satisfies Record<string, { permission: Permission; folder: string; name: string; exists: (db: SocietyDb, id: string) => Promise<number> }>
export type AttachableType = keyof typeof ATTACHABLE
export const isAttachable = (type: string | null | undefined): type is AttachableType => !!type && Object.hasOwn(ATTACHABLE, type)

/** Papers of a proposal, a meeting, a letter ...: not on any unit. */
export async function saveAttachedDocument(db: SocietyDb, actor: { societyId: string; userId: string }, entityType: AttachableType, entityId: string, form: FormData) {
  const target = ATTACHABLE[entityType]
  if (!(await target.exists(db, entityId))) throw fail('notFound', `${target.name} not found`)
  const upload = await checkedUpload(form)
  const doc = await store(db, actor, `societies/${actor.societyId}/${target.folder}/${entityId}`, upload, { unitId: null, entityType, entityId })
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'document', entityId: doc.id, action: 'uploaded', newValues: { on: target.name, kind: upload.kind, title: upload.title } })
  return doc
}

/** The papers attached to one thing, oldest first */
export const attachedDocuments = (db: SocietyDb, entityType: AttachableType, entityId: string) =>
  db.document.findMany({ where: { entityType, entityId }, orderBy: { createdAt: 'asc' } })

/** A thing with papers is not deleted from under them */
export async function refuseIfPapers(db: SocietyDb, entityType: AttachableType, entityId: string) {
  if (await db.document.count({ where: { entityType, entityId } })) throw fail('conflict', `Remove the ${ATTACHABLE[entityType].name.toLowerCase()}'s documents first`)
}

export async function readDocument(db: SocietyDb, id: string) {
  const doc = await db.document.findUnique({ where: { id } })
  if (!doc) throw fail('notFound', 'Document not found')
  return { doc, buffer: await downloadFile(doc.storageKey) }
}

export async function removeDocument(db: SocietyDb, actor: { societyId: string; userId: string }, id: string) {
  const doc = await db.document.findUnique({ where: { id } })
  if (!doc) throw fail('notFound', 'Document not found')
  await db.document.delete({ where: { id } })
  // The last scan of a chain agreement is gone, so the chain shows the copy as missing again
  if (doc.entityType === 'chain' && doc.entityId && (await db.document.count({ where: { entityType: 'chain', entityId: doc.entityId } })) === 0) {
    await db.chainAgreement.updateMany({ where: { id: doc.entityId }, data: { hasCopy: false } })
  }
  await deleteFile(doc.storageKey).catch(() => undefined) // the record is gone either way; an orphaned file is harmless
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'document', entityId: id, action: 'deleted', oldValues: { title: doc.title, kind: doc.kind } })
}
