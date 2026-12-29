/**
 * Authorization policy: who may do what. One table, used by the API route guards, the proxy (page access) and the
 * sidebar, so a menu item is hidden exactly when its page and API would refuse the user.
 * Edge-safe: no server-only imports (the route guard that needs the session lives in lib/guard.ts).
 */
import { type Role, normalizeRole } from '@/lib/roles'

export const PERMISSIONS = {
  /** Anyone signed in to the society, including the read-only auditor. */
  view: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER', 'COMMITTEE', 'OFFICE_STAFF', 'AUDITOR'],
  /** Add and change unit records: owners, certificates, tenants, parking, vehicles, documents. */
  records: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER', 'COMMITTEE', 'OFFICE_STAFF'],
  /** Approve a change of names on a share certificate. */
  transfers: ['PLATFORM', 'CHAIRMAN', 'SECRETARY'],
  /** Bills, bill heads and payments. */
  billing: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER'],
  /** Redevelopment proposals: add and change them, the market rate, send the comparison to the committee. */
  redevelopment: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'COMMITTEE'],
  /** The society's books: accounts, vouchers, locking a year. */
  accounts: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER'],
  /** Raise and close audit points: the one thing the auditor writes. */
  audit: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR'],
  /** The society's office: meetings, letters and the deadline list. */
  office: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER', 'COMMITTEE', 'OFFICE_STAFF'],
  /** The change history: who changed what. */
  history: ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR'],
  /** Society details, buildings and units, office bearers, imports. */
  manage: ['PLATFORM', 'CHAIRMAN', 'SECRETARY'],
  /** Create societies and their first office bearer. */
  platform: ['PLATFORM'],
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

export const can = (role: unknown, permission: Permission): boolean =>
  (PERMISSIONS[permission] as readonly Role[]).includes(normalizeRole(role))

/**
 * Pages that need more than a signed-in user. First match wins; everything not listed is open to anyone in the society.
 * (The API routes behind these pages enforce their own permission as well.)
 */
const PAGE_RULES: ReadonlyArray<readonly [RegExp, Permission]> = [
  [/^\/platform(\/|$)/, 'platform'],
  [/^\/(setup|office-bearers|import)(\/|$)/, 'manage'],
  [/^\/(billing\/settings|payments\/new|bank)(\/|$)/, 'billing'],
  [/^\/vouchers\/new(\/|$)/, 'accounts'],
  [/^\/redevelopment\/new(\/|$)/, 'redevelopment'],
  [/^\/history(\/|$)/, 'history'],
]

export function requiredPermissionForPath(pathname: string): Permission {
  for (const [pattern, permission] of PAGE_RULES) if (pattern.test(pathname)) return permission
  return 'view'
}

export const canAccessPath = (role: unknown, pathname: string): boolean => can(role, requiredPermissionForPath(pathname))

/** Where to send someone who asked for a page they may not open. */
export const FALLBACK_PATH = '/dashboard'
