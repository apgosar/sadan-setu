/** A file made by the app (PDF, Excel) as a response: a PDF opens in the browser, anything else is saved. */
const TYPES = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } as const

export function fileResponse(file: Buffer, name: string): Response {
  const ext = name.endsWith('.xlsx') ? 'xlsx' : 'pdf'
  return new Response(new Uint8Array(file), {
    headers: { 'Content-Type': TYPES[ext], 'Content-Disposition': `${ext === 'pdf' ? 'inline' : 'attachment'}; filename="${name}"`, 'Cache-Control': 'private, no-store' },
  })
}
