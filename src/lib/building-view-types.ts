import type { ColorMode } from '@/lib/status'
import type { Warning } from '@/lib/unit-health'

/** One unit as the building view, its side panel and the units table show it (see lib/building-view.ts). Client-safe. */
export interface UnitView {
  id: string
  unitNumber: string
  floorNumber: number
  category: string
  configuration: string
  carpetAreaSqft: number | null
  builtupAreaSqft: number | null
  occupancyType: string
  /** Off = no longer in use: only in the units list's own filter, and in the dues while it owes */
  isActive: boolean
  ownerNames: string[]
  ownerMobile: string | null
  certificateNames: string[]
  tenantNames: string | null
  rentEndDate: string | null
  parkingSlots: string[]
  vehicles: string[]
  duesPaise: number
  /** Of the dues, what is past its due date */
  overduePaise: number
  /** The unit's colour status in each mode of the building view */
  status: Record<ColorMode, string>
  /** What the office should look at (lib/unit-health.ts); filters match on the codes */
  warnings: Warning[]
}

export interface BuildingView {
  id: string
  name: string
  totalFloors: number
  units: UnitView[]
}
