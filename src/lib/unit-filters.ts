import type { UnitView } from '@/lib/building-view-types'

/**
 * The quick lists of the units page ("tenanted", "rent agreement expired", ...). The dashboard counts the same lists
 * and links into them, so a number on the dashboard is always the number of rows you get. Client-safe.
 */
const has = (u: UnitView, ...codes: string[]) => u.warnings.some((w) => codes.includes(w.code))

export const UNIT_FILTERS: { value: string; label: string; test: (u: UnitView) => boolean }[] = [
  { value: 'ALL', label: 'All units', test: () => true },
  { value: 'TO_CHECK', label: 'Records to check', test: (u) => u.warnings.length > 0 },
  { value: 'TENANTED', label: 'Tenanted', test: (u) => u.occupancyType === 'TENANTED' },
  { value: 'RENT_EXPIRED', label: 'Rent agreement expired or missing', test: (u) => has(u, 'RENT_EXPIRED', 'NO_RENT_AGREEMENT') },
  { value: 'RENT_EXPIRING', label: 'Rent agreement expiring in 30 days', test: (u) => has(u, 'RENT_EXPIRING') },
  { value: 'NO_POLICE', label: 'Tenant police verification pending', test: (u) => has(u, 'NO_POLICE_VERIFICATION') },
  { value: 'NO_CERTIFICATE', label: 'No share certificate', test: (u) => has(u, 'NO_CERTIFICATE') },
  { value: 'NAMES_DIFFER', label: 'Certificate names differ from owners', test: (u) => has(u, 'CERTIFICATE_NAMES_DIFFER') },
  { value: 'NO_OWNER', label: 'No owner recorded', test: (u) => has(u, 'NO_OWNER') },
  { value: 'CHAIN', label: 'Chain agreements missing', test: (u) => has(u, 'NO_CHAIN', 'CHAIN_COPY_MISSING') },
  { value: 'NO_NOMINATION', label: 'No nomination', test: (u) => has(u, 'NO_NOMINATION') },
  { value: 'NO_PARKING', label: 'No parking allotted', test: (u) => u.parkingSlots.length === 0 },
  { value: 'DUES', label: 'Dues outstanding', test: (u) => u.duesPaise > 0 },
]

export const unitFilter = (value: string | null | undefined) => UNIT_FILTERS.find((f) => f.value === value) ?? UNIT_FILTERS[0]
