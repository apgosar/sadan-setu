/**
 * Which of a unit's recorded areas a calculation uses (bill heads per sq ft, redevelopment offers). The agreement area
 * falls back to the carpet area when the agreement does not give its own.
 */
export const AREA_BASES = [
  { value: 'CARPET', label: 'Carpet area' },
  { value: 'BUILTUP', label: 'Built-up area' },
  { value: 'AGREEMENT', label: 'Area as per agreement' },
] as const

export type AreaBasis = (typeof AREA_BASES)[number]['value']

export interface UnitAreas {
  carpetAreaSqft: number | null
  builtupAreaSqft: number | null
  agreementAreaSqft: number | null
}

export const areaBasisLabel = (basis: string | null | undefined) => AREA_BASES.find((a) => a.value === basis)?.label ?? 'Carpet area'

export function areaOf(unit: UnitAreas, basis: string | null | undefined): number | null {
  if (basis === 'BUILTUP') return unit.builtupAreaSqft
  if (basis === 'AGREEMENT') return unit.agreementAreaSqft ?? unit.carpetAreaSqft
  return unit.carpetAreaSqft
}
