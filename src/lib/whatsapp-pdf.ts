import crypto from 'crypto'
import { fail } from '@/lib/errors'
import { getPresignedUrl, uploadFile } from '@/lib/storage'
import { resolveTemplateId, whatsappConfigured } from '@/lib/whatsapp'

/** PDFs sent as the document header of a WhatsApp template (bills, receipts, the redevelopment comparison). */

/** A link WhatsApp can fetch the PDF from: a copy in the bucket with a signed link valid for a week. */
export async function pdfLink(societyId: string, pdf: Buffer): Promise<string | undefined> {
  if ((process.env.STORAGE_PROVIDER ?? 'local') === 'local') return undefined // a local file cannot be fetched by WhatsApp
  const fileName = `${crypto.randomUUID()}.pdf`
  const folder = `societies/${societyId}/shared`
  await uploadFile({ buffer: pdf, mimeType: 'application/pdf', folder, fileName })
  return getPresignedUrl(`${folder}/${fileName}`, 7 * 24 * 3600)
}

/** Refuses to send when WhatsApp is set up but this template's ID is missing (test mode sends without one). */
export function requireTemplate(template: string) {
  if (whatsappConfigured() && !resolveTemplateId(template)) throw fail('unavailable', 'Sending on WhatsApp is not set up yet. Ask the administrator to add the WhatsApp template')
}

