import type { SocietyDb } from '@/lib/db'
import type { BillableUnit } from './heads'

/** Units as the bill heads see them, for the live preview of the bill heads page. */
export async function previewUnits(db: SocietyDb): Promise<(BillableUnit & { id: string; label: string })[]> {
  const units = await db.unit.findMany({
    where: { isActive: true },
    orderBy: [{ building: { sequence: 'asc' } }, { floorNumber: 'asc' }, { unitNumber: 'asc' }],
    select: {
      id: true, unitNumber: true, category: true, configuration: true, occupancy: true, carpetAreaSqft: true, builtupAreaSqft: true, agreementAreaSqft: true,
      building: { select: { name: true } },
      allotments: { where: { toDate: null, chargeable: true }, select: { id: true } },
    },
  })
  return units.map(({ allotments, building, unitNumber, ...u }) => ({ ...u, unitNumber, label: `${unitNumber} · ${building.name}`, parkingSlots: allotments.length }))
}

/** The number a unit's bills and receipts go to: the "Bills to" mobile, else the first current owner's */
export const unitMobile = (u: { billingMobile: string | null; owners: { mobile: string | null }[] }) => u.billingMobile || u.owners.find((o) => o.mobile)?.mobile || null
