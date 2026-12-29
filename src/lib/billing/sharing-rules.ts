/**
 * How the Maharashtra Rules of June 2026 (Rule 106C-12) say each charge is shared between units, checked against the
 * society's bill heads. These are warnings only: the society's registered bye-laws and its auditor decide. Client-safe.
 */
import type { Head } from './heads'

export const HEAD_PURPOSES = [
  { value: 'SERVICE', label: 'Service charges', rule: 'Staff, office, audit, meetings, common electricity: the same amount for every unit' },
  { value: 'SINKING', label: 'Sinking fund', rule: 'At least 0.25% a year of the unit\'s construction cost, as certified by an architect' },
  { value: 'REPAIRS', label: 'Repairs and maintenance fund', rule: 'At least 0.75% a year of the unit\'s construction cost' },
  { value: 'MAJOR_REPAIRS', label: 'Major repairs', rule: 'By carpet area' },
  { value: 'WATER', label: 'Water', rule: 'By the number and size of the unit\'s inlets' },
  { value: 'LIFT', label: 'Lift', rule: 'The same amount for every unit in the building with the lift' },
  { value: 'INSURANCE', label: 'Insurance or lease rent', rule: 'By carpet area' },
  { value: 'PARKING', label: 'Parking', rule: 'At the rate fixed by the general body' },
  { value: 'PROPERTY_TAX', label: 'Property tax', rule: 'As fixed by the local authority' },
  { value: 'EDUCATION', label: 'Education and training fund', rule: '₹10 a month for each member' },
  { value: 'ELECTION', label: 'Election fund', rule: 'The same amount for every unit' },
  { value: 'NON_OCCUPANCY', label: 'Non-occupancy charges', rule: '10% of service charges, only for units given on rent' },
  { value: 'OTHER', label: 'Something else', rule: '' },
] as const
export type HeadPurpose = (typeof HEAD_PURPOSES)[number]['value']
export const headPurpose = (p: string | null | undefined) => HEAD_PURPOSES.find((x) => x.value === p)

const EQUAL = ['SERVICE', 'LIFT', 'EDUCATION', 'ELECTION']
const BY_CARPET_AREA = ['MAJOR_REPAIRS', 'INSURANCE']
const NON_OCCUPANCY_PERCENT = 10
const EDUCATION_PAISE = 1000

/** Where a bill head does not follow the Rules, in plain words. Amounts typed on each bill cannot be checked. */
export function sharingWarnings(head: Head, heads: Head[]): string[] {
  const out: string[] = []
  const purpose = headPurpose(head.purpose)
  if (!purpose || head.method === 'MANUAL') return out
  const name = purpose.label.toLowerCase()

  if (EQUAL.includes(purpose.value)) {
    const sameForAll = head.method === 'FIXED' || ((head.method === 'BY_CATEGORY' || head.method === 'BY_CONFIGURATION') && new Set(Object.values(head.rates ?? {})).size === 1)
    if (!sameForAll) out.push(`The 2026 Rules share ${name} equally: the same amount for every unit`)
    if (purpose.value === 'EDUCATION' && head.method === 'FIXED' && (head.ratePaise ?? 0) < EDUCATION_PAISE) out.push('The 2026 Rules set the education and training fund at ₹10 a month for each member')
  }
  if (BY_CARPET_AREA.includes(purpose.value) && !(head.method === 'PER_SQFT' && (head.areaBasis ?? 'CARPET') === 'CARPET')) {
    out.push(`The 2026 Rules share ${name} by carpet area`)
  }
  if (purpose.value === 'WATER' && head.method === 'PER_SQFT') out.push('The 2026 Rules share water charges by the number and size of inlets, not by area')
  if (purpose.value === 'NON_OCCUPANCY') {
    if (head.method !== 'PERCENT_OF_HEADS') out.push('The 2026 Rules set non-occupancy charges at 10% of service charges')
    else {
      if ((head.percent ?? 0) > NON_OCCUPANCY_PERCENT) out.push('The 2026 Rules set non-occupancy charges at 10% of service charges')
      const others = head.baseHeadIds.map((id) => heads.find((h) => h.id === id)).filter((h): h is Head => !!h && h.purpose !== 'SERVICE')
      if (others.length) out.push(`Non-occupancy charges are worked out on service charges only, not on ${others.map((h) => h.name).join(', ')}`)
    }
    if (!head.onlyTenanted) out.push('Non-occupancy charges are only for units given on rent')
  }
  return out
}
