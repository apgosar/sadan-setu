import { describe, it, expect } from 'vitest'
import { canAccessPath, can, requiredPermissionForPath } from '@/lib/authz'

describe('who may open what', () => {
  it('keeps society setup, office bearers and imports to the Chairman and Secretary', () => {
    for (const path of ['/setup', '/office-bearers', '/import']) {
      for (const role of ['CHAIRMAN', 'SECRETARY', 'PLATFORM']) expect(canAccessPath(role, path)).toBe(true)
      for (const role of ['TREASURER', 'COMMITTEE', 'OFFICE_STAFF', 'AUDITOR']) expect(canAccessPath(role, path)).toBe(false)
    }
  })
  it('lets everyone in the society see the building view and units', () => {
    for (const role of ['CHAIRMAN', 'TREASURER', 'COMMITTEE', 'OFFICE_STAFF', 'AUDITOR']) {
      expect(canAccessPath(role, '/buildings')).toBe(true)
      expect(canAccessPath(role, '/units/u1')).toBe(true)
    }
  })
  it('opens the platform pages only to the platform admin', () => {
    expect(requiredPermissionForPath('/platform')).toBe('platform')
    expect(canAccessPath('PLATFORM', '/platform')).toBe(true)
    expect(canAccessPath('CHAIRMAN', '/platform')).toBe(false)
  })
  it('treats an unknown role as the read-only auditor', () => {
    expect(can('SOMETHING', 'view')).toBe(true)
    expect(can('SOMETHING', 'records')).toBe(false)
  })
})

describe('what each office bearer may change', () => {
  it('lets the auditor only read', () => {
    for (const p of ['records', 'transfers', 'billing', 'redevelopment', 'manage', 'platform'] as const) expect(can('AUDITOR', p)).toBe(false)
  })
  it('keeps share certificate transfers to the Chairman and Secretary', () => {
    expect(can('CHAIRMAN', 'transfers')).toBe(true)
    expect(can('SECRETARY', 'transfers')).toBe(true)
    expect(can('TREASURER', 'transfers')).toBe(false)
    expect(can('COMMITTEE', 'transfers')).toBe(false)
  })
  it('gives billing to the Treasurer but not to the committee or office staff', () => {
    expect(can('TREASURER', 'billing')).toBe(true)
    expect(can('COMMITTEE', 'billing')).toBe(false)
    expect(can('OFFICE_STAFF', 'billing')).toBe(false)
    expect(can('COMMITTEE', 'redevelopment')).toBe(true)
    expect(can('TREASURER', 'redevelopment')).toBe(false)
    expect(can('OFFICE_STAFF', 'redevelopment')).toBe(false)
  })
  it('shows the change history to the managers, the Treasurer and the auditor', () => {
    for (const role of ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR']) expect(canAccessPath(role, '/history')).toBe(true)
    for (const role of ['COMMITTEE', 'OFFICE_STAFF']) expect(canAccessPath(role, '/history')).toBe(false)
  })
  it('lets the auditor raise audit points but not touch the accounts', () => {
    expect(can('AUDITOR', 'audit')).toBe(true)
    expect(can('AUDITOR', 'accounts')).toBe(false)
    expect(can('COMMITTEE', 'accounts')).toBe(false)
    expect(canAccessPath('AUDITOR', '/vouchers')).toBe(true)
    expect(canAccessPath('AUDITOR', '/vouchers/new')).toBe(false)
  })
  it('lets the office staff keep unit records', () => {
    expect(can('OFFICE_STAFF', 'records')).toBe(true)
  })
})
