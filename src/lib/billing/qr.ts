import { create } from 'qrcode'

/**
 * QR codes as one SVG path, for the bill PDF and the screens. Drawn here, so nothing about a member or their dues goes to
 * an outside service.
 */

/** One SVG path for the dark squares, with the quiet zone a scanner needs around it. */
export function qrPath(text: string): { path: string; size: number } {
  const { modules } = create(text, { errorCorrectionLevel: 'M' })
  const margin = 4
  let path = ''
  for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) path += `M${x + margin} ${y + margin}h1v1h-1z`
  return { path, size: modules.size + margin * 2 }
}

/** The code as an inline <svg>, for the PDFs. */
export function qrSvg(text: string, size: string): string {
  const qr = qrPath(text)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${qr.path}" fill="#000"/></svg>`
}
