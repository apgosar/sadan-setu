/**
 * The one definition of roles in a society. Edge-safe and client-safe (no server imports).
 * A role belongs to a membership (a user in one society), not to the user: the same person can be Secretary of one
 * society and a committee member of another. A platform administrator acts with the PLATFORM role in any society.
 */
export const ROLES = ['PLATFORM', 'CHAIRMAN', 'SECRETARY', 'TREASURER', 'COMMITTEE', 'OFFICE_STAFF', 'AUDITOR', 'MEMBER'] as const
export type Role = (typeof ROLES)[number]

/**
 * Roles that can be given to a person in a society. PLATFORM is not one of them, and MEMBER is not given by hand: an
 * owner on record gets it by signing in (lib/member/access.ts).
 */
export const SOCIETY_ROLES = ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'COMMITTEE', 'OFFICE_STAFF', 'AUDITOR'] as const
export type SocietyRole = (typeof SOCIETY_ROLES)[number]

export const ROLE_LABELS: Record<Role, string> = {
  PLATFORM: 'Platform admin',
  CHAIRMAN: 'Chairman',
  SECRETARY: 'Secretary',
  TREASURER: 'Treasurer',
  COMMITTEE: 'Committee member',
  OFFICE_STAFF: 'Office staff',
  AUDITOR: 'Auditor',
  MEMBER: 'Member',
}

export const ROLE_BADGES: Record<Role, string> = {
  PLATFORM: 'badge-primary',
  CHAIRMAN: 'badge-primary',
  SECRETARY: 'badge-info',
  TREASURER: 'badge-success',
  COMMITTEE: 'badge-orange',
  OFFICE_STAFF: 'badge-muted',
  AUDITOR: 'badge-muted',
  MEMBER: 'badge-muted',
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  PLATFORM: 'Everything in every society',
  CHAIRMAN: 'Everything in the society, including office bearers and settings',
  SECRETARY: 'Everything in the society, including office bearers and settings',
  TREASURER: 'Unit records, billing and payments',
  COMMITTEE: 'Unit records; sees billing',
  OFFICE_STAFF: 'Unit records and documents; sees billing',
  AUDITOR: 'Sees everything and raises audit points; changes nothing else',
  MEMBER: 'Their own bills, notices and complaints',
}

export const isRole = (value: unknown): value is Role => typeof value === 'string' && (ROLES as readonly string[]).includes(value)
export const isSocietyRole = (value: unknown): value is SocietyRole => typeof value === 'string' && (SOCIETY_ROLES as readonly string[]).includes(value)

/** Anything we do not recognise is treated as the least-privileged role, never as an error and never as more access. */
export const normalizeRole = (value: unknown): Role => (isRole(value) ? value : 'MEMBER')
