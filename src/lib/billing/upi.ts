/**
 * Paying by UPI: the link every UPI app opens, which bills show as a QR code
 * (lib/billing/qr.ts). Client-safe.
 */

/** name@bank: letters, digits, dot, dash and underscore, then the bank's handle */
export const isUpiId = (v: string) => /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(v)

/**
 * The payment link, or null when the society has no usable UPI ID or nothing is owed. The note carries the unit and the
 * bill number, so the bank statement shows who paid (lib/billing/bank.ts reads it back).
 */
export function upiLink(p: { upiId: string | null | undefined; name: string; amountPaise: number; note: string }): string | null {
  if (!p.upiId || !isUpiId(p.upiId) || p.amountPaise <= 0) return null
  const text = (s: string, max: number) => encodeURIComponent(s.replace(/[^A-Za-z0-9 .-]+/g, '-').trim().slice(0, max))
  return `upi://pay?pa=${p.upiId}&pn=${text(p.name, 50)}&am=${(p.amountPaise / 100).toFixed(2)}&cu=INR&tn=${text(p.note, 50)}`
}

/** The note of a payment of a unit's dues: "A-101 B-26-27-0001" */
export const upiNote = (unitNumber: string, billNumber?: string | null) => [unitNumber, billNumber?.replace(/\//g, '-')].filter(Boolean).join(' ')
