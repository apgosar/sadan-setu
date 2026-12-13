import { describe } from 'vitest'

export const HAS_DB = !!process.env.TEST_DATABASE_URL

/** `describeDb(...)` is `describe(...)` when TEST_DATABASE_URL is set and `describe.skip(...)` otherwise. */
export const describeDb = HAS_DB ? describe : describe.skip

process.env.NEXTAUTH_SECRET ??= 'test-secret-test-secret-test-secret-123'

export async function getDb() {
  return import('@/lib/db')
}

/** Empty every table (keeps the schema). Call from beforeEach. */
export async function resetDb() {
  const { prisma } = await getDb()
  // Never empty a database that is not a test one, whatever DATABASE_URL says
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`
  if (!/_test$/.test(db)) throw new Error(`resetDb refused: "${db}" is not a test database (its name must end in _test)`)
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  if (tables.length === 0) return
  const list = tables.map((t) => `"${t.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`)
}

let counter = 0
const n = () => ++counter

/** A society with one building of `units` flats, and an office bearer to act as. */
export async function seedSociety(opts: { name?: string; units?: number } = {}) {
  const { prisma, societyDb } = await getDb()
  const i = n()
  const society = await prisma.society.create({ data: { name: opts.name ?? `Test CHS ${i}`, code: `T${i}`, address: 'Road 1', city: 'Mumbai' } })
  const user = await prisma.user.create({ data: { name: `Secretary ${i}`, mobile: String(9800000000 + i) } })
  await prisma.societyMembership.create({ data: { userId: user.id, societyId: society.id, role: 'SECRETARY' } })
  const db = societyDb(society.id)
  const building = await db.building.create({ data: { societyId: society.id, name: 'A', totalFloors: 1 } })
  const units = []
  for (let u = 1; u <= (opts.units ?? 2); u++) {
    units.push(await db.unit.create({ data: { societyId: society.id, buildingId: building.id, floorNumber: 1, unitNumber: `A-${100 + u}`, configuration: '2BHK', carpetAreaSqft: 650 } }))
  }
  return { society, user, db, building, units }
}
