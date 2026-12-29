import type { SocietyDb } from '@/lib/db'
import { billingSettings, unitAccounts } from '@/lib/billing/accounts'
import { currentRentAgreement, unitHealth, UNIT_HEALTH_INCLUDE } from '@/lib/unit-health'
import type { UnitView, BuildingView } from '@/lib/building-view-types'

/**
 * Everything the building view and the units list show, for all buildings of the society, in one query.
 * Each unit carries its colour status for every mode, so switching the "Colour by" choice needs no reload, and its
 * dues from its account (lib/billing/accounts.ts).
 */
export async function loadBuildings(db: SocietyDb, societyId: string): Promise<BuildingView[]> {
  const accounts = await unitAccounts(db, await billingSettings(db, societyId))
  const buildings = await db.building.findMany({
    orderBy: [{ sequence: 'asc' }, { name: 'asc' }],
    include: {
      units: {
        include: {
          ...UNIT_HEALTH_INCLUDE,
          owners: { where: { toDate: null }, orderBy: { holderOrder: 'asc' }, select: { name: true, mobile: true, toDate: true } },
          allotments: { where: { toDate: null }, select: { slot: { select: { code: true } } } },
          vehicles: { where: { isActive: true }, select: { registrationNo: true, kind: true } },
        },
      },
    },
  })

  return buildings.map((b) => ({
    id: b.id,
    name: b.name,
    totalFloors: b.totalFloors,
    units: b.units
      .map((u): UnitView => {
        const account = accounts.get(u.id)
        const health = unitHealth({ ...u, account })
        const rent = currentRentAgreement(u.rentAgreements)
        const certificate = u.certificates.find((c) => c.status === 'CURRENT')
        return {
          id: u.id,
          unitNumber: u.unitNumber,
          floorNumber: u.floorNumber,
          category: u.category,
          configuration: u.configuration,
          carpetAreaSqft: u.carpetAreaSqft,
          builtupAreaSqft: u.builtupAreaSqft,
          occupancyType: u.occupancy,
          isActive: u.isActive,
          ownerNames: u.owners.map((o) => o.name),
          ownerMobile: u.owners.find((o) => o.mobile)?.mobile ?? null,
          certificateNames: certificate?.holderNames ?? [],
          tenantNames: u.occupancy === 'TENANTED' ? rent?.tenantNames ?? null : null,
          rentEndDate: u.occupancy === 'TENANTED' && rent ? rent.endDate.toISOString() : null,
          parkingSlots: u.allotments.map((a) => a.slot.code),
          vehicles: u.vehicles.map((v) => v.registrationNo),
          duesPaise: account?.balancePaise ?? u.openingBalancePaise,
          overduePaise: account?.overduePaise ?? 0,
          status: { occupancy: health.occupancy, dues: health.dues, records: health.records },
          warnings: health.warnings,
        }
      })
      .sort((a, c) => a.floorNumber - c.floorNumber || a.unitNumber.localeCompare(c.unitNumber, undefined, { numeric: true })),
  }))
}
