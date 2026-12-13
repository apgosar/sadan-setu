import { beforeEach, expect, it } from 'vitest'
import { readDocument, removeDocument, saveDocument } from '@/lib/documents'
import { createRecord, deleteRecord } from '@/lib/records'
import { describeDb, resetDb, seedSociety } from './helpers/db'

// The smallest file each check accepts: a PDF header is enough for the type check
const PDF = Buffer.from('%PDF-1.4\n%test\n')

function form(fields: Record<string, string>, bytes: Buffer = PDF, name = 'scan.pdf') {
  const f = new FormData()
  f.set('file', new File([new Uint8Array(bytes)], name, { type: 'application/pdf' }))
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

describeDb('documents attached to unit records', () => {
  beforeEach(resetDb)

  it('attaches a scan to a chain agreement, marks its copy on file, and clears that when the last scan goes', async () => {
    const { db, society, user, units } = await seedSociety()
    const actor = { societyId: society.id, userId: user.id }
    const chain = await createRecord(db, actor, 'chain', units[0].id, { sequence: 1, sellerNames: 'Builder', buyerNames: 'Ramesh Patil' })
    expect(chain.hasCopy).toBe(false)

    const doc = await saveDocument(db, actor, units[0].id, form({ kind: 'AGREEMENT', entityType: 'chain', entityId: String(chain.id) }))
    expect(doc).toMatchObject({ entityType: 'chain', entityId: chain.id, title: 'Sale agreement' })
    expect((await db.chainAgreement.findUnique({ where: { id: String(chain.id) } }))?.hasCopy).toBe(true)
    expect((await readDocument(db, doc.id)).buffer.equals(PDF)).toBe(true)

    await removeDocument(db, actor, doc.id)
    expect((await db.chainAgreement.findUnique({ where: { id: String(chain.id) } }))?.hasCopy).toBe(false)
  })

  it('refuses a record of another unit, a file that is not a PDF or photo, and an untitled "Other" document', async () => {
    const { db, society, user, units } = await seedSociety()
    const actor = { societyId: society.id, userId: user.id }
    const certificate = await createRecord(db, actor, 'certificate', units[1].id, { certificateNo: '7', holderNames: ['Kavita Shah'] })

    await expect(saveDocument(db, actor, units[0].id, form({ kind: 'SHARE_CERTIFICATE', entityType: 'certificate', entityId: String(certificate.id) }))).rejects.toThrow(/not on this unit/)
    await expect(saveDocument(db, actor, units[0].id, form({ kind: 'SHARE_CERTIFICATE', entityType: 'nonsense', entityId: 'x' }))).rejects.toThrow(/which record/)
    await expect(saveDocument(db, actor, units[0].id, form({ kind: 'OTHER' }))).rejects.toThrow(/title/)
    await expect(saveDocument(db, actor, units[0].id, form({ kind: 'NOC' }, Buffer.from('MZ not a document'), 'a.exe'))).rejects.toThrow(/PDF or a photo/)
    expect(await db.document.count()).toBe(0)
  })

  it('cannot attach to a record of another society', async () => {
    const a = await seedSociety()
    const b = await seedSociety()
    const rent = await createRecord(b.db, { societyId: b.society.id, userId: b.user.id }, 'rent', b.units[0].id, { tenantNames: 'Ravi', startDate: '2026-01-01', endDate: '2026-12-31' })
    await expect(saveDocument(a.db, { societyId: a.society.id, userId: a.user.id }, a.units[0].id, form({ kind: 'RENT_AGREEMENT', entityType: 'rent', entityId: String(rent.id) }))).rejects.toThrow(/not on this unit/)
  })

  it('keeps the scans of a deleted record under the unit', async () => {
    const { db, society, user, units } = await seedSociety()
    const actor = { societyId: society.id, userId: user.id }
    const vehicle = await createRecord(db, actor, 'vehicle', units[0].id, { registrationNo: 'MH01AB1234' })
    const doc = await saveDocument(db, actor, units[0].id, form({ kind: 'VEHICLE_RC', entityType: 'vehicle', entityId: String(vehicle.id) }))
    await deleteRecord(db, actor, 'vehicle', String(vehicle.id))
    expect(await db.document.findUnique({ where: { id: doc.id } })).toMatchObject({ unitId: units[0].id, entityType: null, entityId: null })
  })
})
