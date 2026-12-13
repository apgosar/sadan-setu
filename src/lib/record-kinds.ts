import { z } from 'zod'
import { normalizePhone, PHONE_ERROR } from '@/lib/phone'
import { CERTIFICATE_STATUS, VEHICLE_KINDS, type DocumentKind } from '@/lib/status'

/**
 * The records kept under a unit (owners, share certificates, nominations, chain agreements, rent agreements, vehicles,
 * parking allotments), described once. From this one description come the form on the unit page, the validation of
 * the API (the same zod schema on both sides), the values shown in the list, and the Excel import columns.
 * Client-safe.
 */

export type FieldType = 'text' | 'textarea' | 'date' | 'number' | 'money' | 'select' | 'checkbox' | 'names' | 'phone' | 'slot'

export interface FieldDef {
  /** The column in the database. A money field's column holds paise; the form shows rupees. */
  key: string
  label: string
  type: FieldType
  required?: boolean
  hint?: string
  options?: readonly { value: string; label: string }[]
  /** Shown in the record's card heading rather than in its details */
  title?: boolean
  /** Narrow fields sit two to a row on a wide screen */
  half?: boolean
}

export interface RecordKind {
  kind: string
  /** Prisma model accessor */
  model: 'ownership' | 'shareCertificate' | 'nomination' | 'chainAgreement' | 'rentAgreement' | 'vehicle' | 'parkingAllotment'
  singular: string
  plural: string
  fields: FieldDef[]
  /** The papers that can be attached to one of these records; the first is the usual one */
  documents: readonly DocumentKind[]
  orderBy: Record<string, 'asc' | 'desc'>
}

const f = (key: string, label: string, type: FieldType, extra: Partial<FieldDef> = {}): FieldDef => ({ key, label, type, ...extra })

export const RECORD_KINDS = {
  owner: {
    kind: 'owner', model: 'ownership', singular: 'owner', plural: 'Owners', documents: ['ID_PROOF', 'OTHER'], orderBy: { holderOrder: 'asc' },
    fields: [
      f('name', 'Name', 'text', { required: true, title: true }),
      f('mobile', 'Mobile (WhatsApp)', 'phone', { half: true }),
      f('email', 'Email', 'text', { half: true }),
      f('holderOrder', 'Holder order', 'number', { half: true, hint: '1 for the first name on the share certificate' }),
      f('sharePercent', 'Share %', 'number', { half: true }),
      f('fromDate', 'Owner since', 'date', { half: true }),
      f('toDate', 'Owner until', 'date', { half: true, hint: 'Leave blank for a current owner' }),
    ],
  },
  certificate: {
    kind: 'certificate', model: 'shareCertificate', singular: 'share certificate', plural: 'Share certificates', documents: ['SHARE_CERTIFICATE', 'TRANSFER_PAPERS', 'OTHER'], orderBy: { createdAt: 'desc' },
    fields: [
      f('certificateNo', 'Certificate no.', 'text', { required: true, title: true, half: true }),
      f('status', 'Status', 'select', { half: true, options: Object.entries(CERTIFICATE_STATUS).map(([value, s]) => ({ value, label: s.label })) }),
      f('holderNames', 'Names on the certificate', 'names', { required: true, hint: 'One name per line, in the order printed' }),
      f('sharesCount', 'Number of shares', 'number', { half: true }),
      f('distinctiveFrom', 'Distinctive no. from', 'number', { half: true }),
      f('distinctiveTo', 'Distinctive no. to', 'number', { half: true }),
      f('issuedOn', 'Issued on', 'date', { half: true }),
      f('lastUpdatedOn', 'Names last updated on', 'date', { half: true }),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  nomination: {
    kind: 'nomination', model: 'nomination', singular: 'nomination', plural: 'Nominations', documents: ['NOMINATION', 'OTHER'], orderBy: { createdAt: 'asc' },
    fields: [
      f('nomineeName', 'Nominee', 'text', { required: true, title: true }),
      f('relationship', 'Relationship', 'text', { half: true }),
      f('sharePercent', 'Share %', 'number', { half: true }),
      f('nominatedOn', 'Nominated on', 'date', { half: true }),
      f('recordedOn', 'Recorded by society on', 'date', { half: true }),
    ],
  },
  chain: {
    kind: 'chain', model: 'chainAgreement', singular: 'chain agreement', plural: 'Chain agreements', documents: ['AGREEMENT', 'INDEX_II', 'OTHER'], orderBy: { sequence: 'asc' },
    fields: [
      f('sequence', 'Link no.', 'number', { required: true, half: true, hint: '1 for the first sale by the builder' }),
      f('agreementDate', 'Agreement date', 'date', { half: true }),
      f('sellerNames', 'Seller(s)', 'text', { required: true, title: true }),
      f('buyerNames', 'Buyer(s)', 'text', { required: true, title: true }),
      f('registrationNo', 'Registration no.', 'text', { half: true }),
      f('stampDutyPaise', 'Stamp duty paid (₹)', 'money', { half: true }),
      f('hasCopy', 'The society has a copy of this agreement', 'checkbox'),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  rent: {
    kind: 'rent', model: 'rentAgreement', singular: 'rent agreement', plural: 'Rent agreements', documents: ['RENT_AGREEMENT', 'POLICE_VERIFICATION', 'NOC', 'ID_PROOF', 'OTHER'], orderBy: { endDate: 'desc' },
    fields: [
      f('tenantNames', 'Tenant(s)', 'text', { required: true, title: true }),
      f('tenantMobile', 'Tenant mobile', 'phone', { half: true }),
      f('monthlyRentPaise', 'Monthly rent (₹)', 'money', { half: true }),
      f('startDate', 'Start date', 'date', { required: true, half: true }),
      f('endDate', 'End date', 'date', { required: true, half: true }),
      f('registrationNo', 'Registration no.', 'text', { half: true }),
      f('nocIssuedOn', 'Society NOC issued on', 'date', { half: true }),
      f('policeVerified', 'Police verification done', 'checkbox'),
      f('policeVerifiedOn', 'Police verification date', 'date', { half: true }),
      f('endedOn', 'Tenant left on', 'date', { half: true, hint: 'Only if they left before the end date' }),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  vehicle: {
    kind: 'vehicle', model: 'vehicle', singular: 'vehicle', plural: 'Vehicles', documents: ['VEHICLE_RC', 'OTHER'], orderBy: { createdAt: 'asc' },
    fields: [
      f('registrationNo', 'Registration no.', 'text', { required: true, title: true, half: true, hint: 'For example MH01AB1234' }),
      f('kind', 'Type', 'select', { half: true, options: VEHICLE_KINDS }),
      f('makeModel', 'Make and model', 'text', { half: true }),
      f('ownerName', 'Owner', 'text', { half: true }),
      f('stickerNo', 'Sticker / tag no.', 'text', { half: true }),
      f('slotId', 'Parks in', 'slot', { half: true }),
      f('isActive', 'Still with the society', 'checkbox'),
    ],
  },
  allotment: {
    kind: 'allotment', model: 'parkingAllotment', singular: 'parking allotment', plural: 'Parking', documents: ['PARKING_LETTER', 'OTHER'], orderBy: { createdAt: 'asc' },
    fields: [
      f('slotId', 'Parking slot', 'slot', { required: true, title: true }),
      f('fromDate', 'Allotted on', 'date', { half: true }),
      f('toDate', 'Given up on', 'date', { half: true, hint: 'Leave blank while it is still allotted' }),
      f('chargeable', 'Parking charges apply', 'checkbox'),
    ],
  },
} as const satisfies Record<string, RecordKind>

export type RecordKindName = keyof typeof RECORD_KINDS
export const isRecordKind = (k: string): k is RecordKindName => k in RECORD_KINDS

// ── Validation ────────────────────────────────────────────────────────────────

const blank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '')

/** Value of one field as the database stores it, from what a form or a spreadsheet cell holds. */
function fieldSchema(field: FieldDef) {
  const need = `${field.label} is required`
  const optional = <T,>(inner: z.ZodType<T>) =>
    z.unknown().transform((v, ctx): T | null => {
      if (blank(v)) {
        if (field.required) ctx.addIssue({ code: 'custom', message: need })
        return null
      }
      const r = inner.safeParse(v)
      if (!r.success) {
        ctx.addIssue({ code: 'custom', message: r.error.issues[0]?.message ?? `${field.label} is not valid` })
        return null
      }
      return r.data
    })

  switch (field.type) {
    case 'checkbox':
      return z.unknown().transform((v) => v === true || v === 'true' || v === 'on' || v === 1 || v === '1' || (typeof v === 'string' && /^(yes|y)$/i.test(v.trim())))
    case 'number':
      return optional(z.coerce.number({ message: `${field.label} must be a number` }).refine(Number.isFinite, `${field.label} must be a number`))
    case 'money':
      return optional(z.coerce.number({ message: `${field.label} must be an amount` }).min(0, `${field.label} cannot be negative`).transform((r) => Math.round(r * 100)))
    case 'date':
      return optional(z.union([z.date(), z.string().trim()]).transform((v, ctx) => {
        const d = v instanceof Date ? v : parseDate(v)
        if (!d) { ctx.addIssue({ code: 'custom', message: `${field.label} is not a valid date` }); return z.NEVER }
        return d
      }))
    case 'select':
      return optional(z.string().refine((v) => !field.options || field.options.some((o) => o.value === v), `Choose a ${field.label.toLowerCase()}`))
    case 'names':
      return z.unknown().transform((v, ctx) => {
        const names = (Array.isArray(v) ? v.map(String) : String(v ?? '').split(/\r?\n|;/)).map((s) => s.trim()).filter(Boolean)
        if (field.required && names.length === 0) ctx.addIssue({ code: 'custom', message: need })
        return names
      })
    case 'phone':
      return optional(z.string().transform((v, ctx) => {
        const p = normalizePhone(v)
        if (!p.ok) { ctx.addIssue({ code: 'custom', message: PHONE_ERROR }); return z.NEVER }
        return p.value
      }))
    case 'textarea':
      return optional(z.string().trim().max(2000, `${field.label} is too long`))
    case 'slot':
    case 'text':
      return optional(z.coerce.string().trim().max(200, `${field.label} is too long`))
  }
}

/** Accepts 2024-03-31, 31/03/2024, 31-03-2024 and 31.03.2024. */
export function parseDate(text: string): Date | null {
  const s = text.trim()
  let y: number, m: number, d: number
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (match) [y, m, d] = [+match[1], +match[2], +match[3]]
  else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [d, m, y] = [+match[1], +match[2], +match[3]]
  else return null
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null
}

export function recordSchema(kind: RecordKindName) {
  const shape: Record<string, z.ZodType> = {}
  for (const field of RECORD_KINDS[kind].fields as readonly FieldDef[]) shape[field.key] = fieldSchema(field)
  // A field left out of the body counts as blank (null), so callers need not send every field (zod v4 would refuse them)
  const keys = Object.keys(shape)
  const withBlanks = (body: unknown) =>
    body && typeof body === 'object' && !Array.isArray(body) ? { ...Object.fromEntries(keys.map((k) => [k, null])), ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) } : body
  return z.preprocess(withBlanks, z.object(shape)).transform((data) => {
    if (kind === 'vehicle' && typeof data.registrationNo === 'string') data.registrationNo = data.registrationNo.replace(/[\s-]/g, '').toUpperCase()
    if (kind === 'certificate' && !data.status) data.status = 'CURRENT'
    if (kind === 'vehicle' && !data.kind) data.kind = 'CAR'
    if (kind === 'owner' && data.holderOrder == null) data.holderOrder = 1
    if (kind === 'owner' && typeof data.email === 'string') data.email = data.email.toLowerCase()
    return data
  })
}

// ── Form values ───────────────────────────────────────────────────────────────

const isoDay = (d: unknown) => (d ? new Date(d as string).toISOString().slice(0, 10) : '')

/** What a form shows for a stored record (dates as yyyy-mm-dd, paise as rupees, names one per line). */
export function toFormValues(kind: RecordKindName, record: Record<string, unknown> | null): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {}
  for (const field of RECORD_KINDS[kind].fields as readonly FieldDef[]) {
    const v = record?.[field.key]
    if (field.type === 'checkbox') out[field.key] = record ? !!v : field.key === 'isActive' || field.key === 'chargeable'
    else if (field.type === 'date') out[field.key] = isoDay(v)
    else if (field.type === 'money') out[field.key] = typeof v === 'number' ? String(v / 100) : ''
    else if (field.type === 'names') out[field.key] = Array.isArray(v) ? v.join('\n') : ''
    else out[field.key] = v == null ? '' : String(v)
  }
  return out
}
