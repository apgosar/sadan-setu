import { duesStatus } from '@/lib/billing/ledger'
import { rentStatus } from '@/lib/status'

/**
 * What the society's records say about one unit: its colour in each mode of the building view, and the list of things
 * the office should look at (no share certificate, rent agreement expired, ...). Pure and client-safe: the building
 * view, the units list filters, the unit page and the dashboard all use it, so they never disagree.
 */

export type Severity = 'missing' | 'attention'
export interface Warning {
  code: string
  severity: Severity
  message: string
}

export interface UnitFacts {
  category: string
  occupancy: string
  openingBalancePaise: number
  /** The unit's account (lib/billing/accounts.ts), when loaded */
  account?: { balancePaise: number; daysOverdue: number }
  owners: { name: string; toDate: Date | string | null }[]
  certificates: { status: string; holderNames: string[] }[]
  chainAgreements: { sequence: number; hasCopy: boolean }[]
  nominations: unknown[]
  rentAgreements: { endDate: Date | string; endedOn: Date | string | null; policeVerified: boolean }[]
}

export interface UnitHealth {
  occupancy: string
  dues: string
  records: string
  warnings: Warning[]
}

const norm = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '')

/** The rent agreement in force: the latest that has not ended early. */
export function currentRentAgreement<T extends { endDate: Date | string; endedOn: Date | string | null }>(list: T[]): T | null {
  return [...list].filter((a) => !a.endedOn).sort((a, b) => +new Date(b.endDate) - +new Date(a.endDate))[0] ?? null
}

export function unitWarnings(u: UnitFacts, today = new Date()): Warning[] {
  const out: Warning[] = []
  const add = (code: string, severity: Severity, message: string) => out.push({ code, severity, message })

  const owners = u.owners.filter((o) => !o.toDate)
  const certificate = u.certificates.find((c) => c.status === 'CURRENT')
  if (owners.length === 0) add('NO_OWNER', 'missing', 'No owner recorded')
  if (!certificate) add('NO_CERTIFICATE', 'missing', 'No share certificate recorded')
  else if (owners.length > 0) {
    const onCertificate = new Set(certificate.holderNames.map(norm))
    const differs = owners.length !== certificate.holderNames.length || owners.some((o) => !onCertificate.has(norm(o.name)))
    if (differs) add('CERTIFICATE_NAMES_DIFFER', 'attention', 'Names on the share certificate differ from the owners')
  }

  if (u.chainAgreements.length === 0) add('NO_CHAIN', 'attention', 'No chain agreements recorded')
  else {
    const missing = u.chainAgreements.filter((c) => !c.hasCopy).length
    if (missing > 0) add('CHAIN_COPY_MISSING', 'attention', `${missing} chain agreement${missing === 1 ? '' : 's'} without a copy`)
  }
  if (u.nominations.length === 0) add('NO_NOMINATION', 'attention', 'No nomination recorded')

  if (u.occupancy === 'TENANTED') {
    const current = currentRentAgreement(u.rentAgreements)
    if (!current) add('NO_RENT_AGREEMENT', 'missing', 'Tenanted, but no rent agreement recorded')
    else {
      const status = rentStatus(current, today)
      if (status === 'EXPIRED') add('RENT_EXPIRED', 'missing', 'Rent agreement has expired')
      if (status === 'EXPIRING') add('RENT_EXPIRING', 'attention', 'Rent agreement expires within 30 days')
      if (!current.policeVerified) add('NO_POLICE_VERIFICATION', 'attention', 'Tenant police verification not recorded')
    }
  }
  return out
}

export function unitHealth(u: UnitFacts, today = new Date()): UnitHealth {
  const warnings = unitWarnings(u, today)

  let occupancy = u.occupancy in { OWNER_OCCUPIED: 1, OWNER_FAMILY: 1, TENANTED: 1, VACANT: 1 } ? u.occupancy : 'OWNER_OCCUPIED'
  if (occupancy === 'TENANTED' && warnings.some((w) => w.code === 'RENT_EXPIRED' || w.code === 'NO_RENT_AGREEMENT')) occupancy = 'TENANT_AGREEMENT_EXPIRED'

  // Without the account loaded, dues are what was brought forward from the old books
  const dues = duesStatus(u.account ?? { balancePaise: u.openingBalancePaise, daysOverdue: 0 })

  const records = warnings.some((w) => w.severity === 'missing') ? 'RECORDS_MISSING' : warnings.length > 0 ? 'RECORDS_ATTENTION' : 'RECORDS_OK'
  return { occupancy, dues, records, warnings }
}

/** The relations to load with a unit for unitHealth(). */
export const UNIT_HEALTH_INCLUDE = {
  owners: { select: { name: true, toDate: true } },
  certificates: { select: { status: true, holderNames: true } },
  chainAgreements: { select: { sequence: true, hasCopy: true } },
  nominations: { select: { id: true } },
  rentAgreements: { select: { tenantNames: true, endDate: true, endedOn: true, policeVerified: true } },
} as const
