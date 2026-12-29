import type { SocietyDb } from '@/lib/db'
import { formatDate } from '@/lib/format'
import { escapeHtml } from '@/lib/html-escape'

/**
 * The society's printed documents (bills, receipts, the redevelopment comparison): one letterhead and one set of print
 * styles, rendered to PDF by Chromium. Print-only CSS lives here, never in the app's screens.
 */

export const e = (v: string | null | undefined) => escapeHtml(v ?? '')

export type SocietyRow = NonNullable<Awaited<ReturnType<SocietyDb['society']['findUnique']>>>

// Print styles for the PDF only (rendered by Chromium, never part of the app's screens)
const STYLE = `
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; font-size: 12px; margin: 0; }
  .head { text-align: center; border-bottom: 2px solid #1f2937; padding-bottom: 10px; margin-bottom: 14px; }
  .head h1 { font-size: 18px; margin: 0 0 4px; }
  .head p { margin: 2px 0; color: #4b5563; }
  h2 { text-align: center; font-size: 14px; letter-spacing: 1px; margin: 0 0 12px; }
  .meta { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
  .meta table td { padding: 2px 8px 2px 0; vertical-align: top; }
  .meta .k { color: #6b7280; }
  table.lines { width: 100%; border-collapse: collapse; }
  table.lines th, table.lines td { border: 1px solid #d1d5db; padding: 6px 8px; }
  table.lines th { background: #f3f4f6; text-align: left; }
  table.lines td.num, table.lines th.num { text-align: right; white-space: nowrap; }
  table.lines .basis { color: #6b7280; font-size: 10px; }
  table.lines tr.sub td { background: #f9fafb; font-weight: bold; }
  table.lines tr.total td { background: #eef2ff; font-weight: bold; font-size: 13px; }
  .words { margin: 8px 0 14px; font-style: italic; }
  .box { border: 1px solid #d1d5db; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; }
  .box h3 { margin: 0 0 6px; font-size: 12px; }
  .pay { display: flex; justify-content: space-between; gap: 16px; line-height: 1.5; break-inside: avoid; }
  .pay .qr { text-align: center; font-size: 10px; line-height: 1.3; color: #374151; flex-shrink: 0; }
  .note { white-space: pre-wrap; color: #374151; }
  .sign { margin-top: 36px; display: flex; justify-content: space-between; align-items: flex-end; color: #6b7280; }
  .sign strong { color: #1f2937; }
  .stamp { border: 2px solid #b91c1c; color: #b91c1c; display: inline-block; padding: 4px 10px; font-weight: bold; transform: rotate(-4deg); margin-bottom: 10px; }
`

export function letterhead(s: SocietyRow) {
  const reg = [s.registrationNumber ? `Regn. No. ${e(s.registrationNumber)}` : '', s.registrationDate ? `dated ${formatDate(s.registrationDate)}` : ''].filter(Boolean).join(' ')
  const contact = [s.contactNumbers ? `Phone ${e(s.contactNumbers)}` : '', s.email ? e(s.email) : '', s.gstin ? `GSTIN ${e(s.gstin)}` : ''].filter(Boolean).join(' · ')
  return `<div class="head"><h1>${e(s.name)}</h1>${reg ? `<p>${reg}</p>` : ''}<p>${e([s.address, s.city, s.pincode].filter(Boolean).join(', '))}</p>${contact ? `<p>${contact}</p>` : ''}</div>`
}

/** A whole printable page: the shared print styles plus any of the document's own. */
export const page = (title: string, body: string, extraStyle = '') => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${e(title)}</title><style>${STYLE}${extraStyle}</style></head><body>${body}</body></html>`

