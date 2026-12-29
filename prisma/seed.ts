/**
 * Demo data for development: a platform admin and two societies whose units are in every state the building view
 * colours (owner-occupied, tenanted, rent agreement expiring or expired, vacant, dues, missing records).
 *
 *   npm run db:seed            (wipes the demo societies and creates them again)
 *
 * Sign in with a mobile number below and SEED_PASSWORD (default in .env.example). Never run against production.
 */
import { Prisma, PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { generateUnits, GeneratorSchema } from '../src/lib/structure'
import { societyDb } from '../src/lib/db'
import { createRun, issueRun } from '../src/lib/billing/runs'
import { PaymentSchema, recordPayment } from '../src/lib/billing/payments'
import { addStandardDeadlines } from '../src/lib/office/deadlines'
import { addMonths, nextOn, STANDARD_DEADLINES } from '../src/lib/office/standard-deadlines'
import { actOnLetter, createLetter } from '../src/lib/office/letters'
import { actOnMeeting, createMeeting, updateItem } from '../src/lib/office/meetings'
import { AccountSchema, setBooksStart, setHeadAccount, updateAccount } from '../src/lib/accounts/manage'
import { createAuditPoint, actOnAuditPoint } from '../src/lib/accounts/audit-points'
import { createVoucher, VoucherSchema } from '../src/lib/accounts/vouchers'
import { loadBooks, yearStart } from '../src/lib/accounts/books'
import { importStatement } from '../src/lib/billing/bank'
import { scopedTo } from '../src/lib/tenancy'

if (process.env.NODE_ENV === 'production') throw new Error('The demo seed is for development databases only')

const prisma = new PrismaClient()
const PASSWORD = process.env.SEED_PASSWORD || 'Sahakar@2026'

const PEOPLE = {
  platform: { name: 'Platform Admin', mobile: '9000000001', email: 'admin@example.com' },
  secretary: { name: 'Meera Kulkarni', mobile: '9000000002', email: 'secretary@example.com' },
  treasurer: { name: 'Prakash Joshi', mobile: '9000000003', email: 'treasurer@example.com' },
  auditor: { name: 'S. Deshpande', mobile: '9000000004', email: 'auditor@example.com' },
  member: { name: 'Anita Gokhale', mobile: '9000000005', email: 'member@example.com' },
}

const FIRST = ['Ramesh', 'Sunita', 'Anil', 'Kavita', 'Suresh', 'Priya', 'Vijay', 'Neha', 'Mahesh', 'Asha', 'Rajesh', 'Pooja', 'Sanjay', 'Deepa', 'Ajay', 'Smita', 'Nitin', 'Varsha', 'Ganesh', 'Swati', 'Rahul', 'Anjali', 'Sachin', 'Shweta']
const LAST = ['Patil', 'Deshmukh', 'Joshi', 'Kulkarni', 'Shah', 'Mehta', 'Pawar', 'Jadhav', 'Iyer', 'Nair', 'Gupta', 'Shinde', 'Chavan', 'Bhosale', 'Rao', 'Desai', 'Gokhale', 'Sawant']

/**
 * Two months of bills with most of them paid, and a bank statement that has the payments, one from a member that is not
 * recorded yet, and the society's own costs. Uses the app's own functions, so the numbers are what the app would make.
 */
async function demoBilling(societyId: string, userId: string, seed: number) {
  const db = societyDb(societyId)
  const actor = { societyId, userId }
  const r = rng(seed)
  const now = new Date()
  const month = (back: number, d: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, d))
  const slash = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/')
  const statement: string[][] = [['Date', 'Narration', 'Chq./Ref.No.', 'Withdrawal Amt.', 'Deposit Amt.']]
  for (const back of [2, 1]) {
    const run = await createRun(db, actor, { periodStart: month(back, 1), billDate: month(back, 1), dueDate: month(back, 15) })
    await issueRun(db, actor, run.id)
    const bills = await db.bill.findMany({ where: { runId: run.id }, orderBy: { number: 'asc' }, include: { unit: { select: { unitNumber: true } } } })
    for (const [i, b] of bills.entries()) {
      if (b.totalDuePaise <= 0 || r() < 0.2) continue
      const paidOn = month(back, 4 + Math.floor(r() * 20))
      const mode = (['UPI', 'UPI', 'UPI', 'NEFT', 'CHEQUE', 'CASH'] as const)[Math.floor(r() * 6)]
      const reference = mode === 'CASH' ? null : mode === 'CHEQUE' ? String(100000 + i + back * 1000) : `${back}${String(Math.floor(r() * 1e10)).padStart(11, '4')}`
      const amount = b.totalDuePaise / 100
      if (mode !== 'CASH') statement.push([slash(paidOn), `${mode}/${(b.billedToName ?? '').split(',')[0].toUpperCase()}/${b.unit.unitNumber}`, reference!, '', amount.toFixed(2)])
      if (back === 1 && i % 9 === 4) continue // on the statement, but not recorded here yet
      await recordPayment(db, actor, PaymentSchema.parse({ unitId: b.unitId, amount, paidOn, mode, reference, payerName: b.billedToName?.split(',')[0] ?? null, bankName: mode === 'CHEQUE' ? 'Bank of Maharashtra' : null }))
    }
    statement.push([slash(month(back, 7)), 'ACH D- ELECTRICITY COMMON METER', '', '18450.00', ''], [slash(month(back, 28)), 'SAVINGS INTEREST', '', '', '1240.00'])
  }
  await importStatement(db, actor, Buffer.from(statement.map((row) => row.join(',')).join('\n')))
}

/** The books from 1 April with balances that agree, the society's costs, and two questions from the auditor. */
async function demoAccounts(societyId: string, userId: string, auditorId: string) {
  const db = societyDb(societyId)
  const actor = { societyId, userId }
  const start = yearStart(new Date())
  await setBooksStart(db, actor, start)
  const accounts = await db.account.findMany()
  const id = (name: string) => accounts.find((a) => a.name === name)!.id
  const opening = async (name: string, rupees: number) => {
    const a = accounts.find((x) => x.name === name)!
    await updateAccount(db, actor, a.id, AccountSchema.parse({ name, type: a.type, heading: a.heading, moneyKind: a.moneyKind, opening: rupees }))
  }
  for (const [name, rupees] of [['Members\' share capital', 30500], ['Reserve fund', 412000], ['Sinking fund', 1865000], ['Repairs and maintenance fund', 640000], ['Bank account', 486250], ['Cash in hand', 4200], ['Fixed deposits', 2650000], ['Deposits given', 38000]] as const) await opening(name, rupees)
  // What the assets are above the funds is what earlier years left over
  await opening('Income and expenditure account', (await loadBooks(db, societyId))!.differencePaise / 100)

  const pay = (day: Date, spentOn: string, party: string, rupees: number, narration: string, extra: Record<string, unknown> = {}, tds = 0) => createVoucher(db, actor, VoucherSchema.parse({
    kind: 'PAYMENT', voucherDate: day, party, narration, lines: [{ accountId: id(spentOn), debit: rupees }, ...(tds ? [{ accountId: id('TDS payable'), credit: tds }] : []), { accountId: id('Bank account'), credit: rupees - tds }], ...extra,
  }))
  const electricity = await db.bankEntry.findMany({ where: { narration: { contains: 'ELECTRICITY' } }, orderBy: { entryDate: 'asc' } })
  for (const e of electricity) await pay(e.entryDate, 'Electricity', 'Adani Electricity', -Number(e.amountPaise) / 100, 'Common meter', { bankEntryId: e.id })
  const today = new Date(new Date().toISOString().slice(0, 10))
  for (const back of [2, 1]) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 25))
    if (day < start) continue
    await pay(day, 'Security', 'Raksha Security Services', 46000, 'Guards for the month', { reference: `N${back}45201187` }, 920)
    await pay(day, 'Housekeeping', 'Swachh Services', 21500, 'Housekeeping for the month')
    await pay(day, 'Lift maintenance', 'Otis Elevator Company', 9440, 'Maintenance contract')
  }
  await createVoucher(db, actor, VoucherSchema.parse({ kind: 'CONTRA', voucherDate: today, narration: 'Cash for small expenses', lines: [{ accountId: id('Cash in hand'), debit: 5000 }, { accountId: id('Bank account'), credit: 5000 }] }))
  const head = await db.billHead.findFirst({ where: { purpose: null } })
  if (head) await setHeadAccount(db, actor, { headId: head.id, accountId: id('Other income') })

  const year = `${String((start.getUTCFullYear() - 1) % 100)}-${String(start.getUTCFullYear() % 100)}`
  const auditor = { societyId, userId: auditorId }
  const bill = await createAuditPoint(db, auditor, { year, title: 'No bill for terrace waterproofing', details: 'Payment of ₹1,18,000 in January has no invoice on file.' })
  await actOnAuditPoint(db, actor, bill.id, { action: 'reply', reply: 'The contractor has sent a copy of the invoice. It is uploaded with this point.' }, true)
  await createAuditPoint(db, auditor, { year, title: 'Fixed deposit receipts not seen', details: null })
}

/** Deadlines, meetings and letters, as an office would have them half way through the year. */
async function demoOffice(societyId: string, userId: string) {
  const db = societyDb(societyId)
  const actor = { societyId, userId }
  const today = new Date(new Date().toISOString().slice(0, 10))
  await addStandardDeadlines(db, actor, STANDARD_DEADLINES.map((s, i) => ({ key: s.key, dueDate: s.on ? nextOn(s.on, today) : addMonths(today, i - 9) })))
  const place = { startTime: '18:30', venue: 'Society hall, ground floor', membersTotal: null, title: null }
  const held = await createMeeting(db, actor, { ...place, kind: 'AGM', meetingDate: addMonths(today, -3), noticeDate: addMonths(today, -4), standardAgenda: true })
  for (const [i, item] of (await db.meetingItem.findMany({ where: { meetingId: held.id }, orderBy: { sequence: 'asc' } })).entries()) {
    await updateItem(db, actor, item.id, { title: item.title, details: null, resolution: i === 0 ? 'The minutes were read and confirmed.' : i === 3 ? 'Resolved that M/s Kulkarni & Associates be appointed statutory auditor for the coming year.' : 'Resolved as proposed.', proposedBy: 'Asha Pawar', secondedBy: 'Vijay Joshi', votesFor: 31, votesAgainst: 0, result: i === 0 ? 'NOTED' : 'PASSED' })
  }
  await actOnMeeting(db, actor, held.id, { action: 'held', membersPresent: 31, chairedBy: 'Rajesh Bhosale', minutes: null })
  await createMeeting(db, actor, { ...place, kind: 'COMMITTEE', meetingDate: addMonths(today, 1), noticeDate: null, standardAgenda: true })
  const unit = await db.unit.findFirstOrThrow({ where: { occupancy: 'OWNER_OCCUPIED' }, orderBy: { unitNumber: 'asc' } })
  const residence = await createLetter(db, actor, { kind: 'RESIDENCE', unitId: unit.id })
  await actOnLetter(db, actor, residence.id, { action: 'issue' })
  await createLetter(db, actor, { kind: 'RENOVATION', unitId: unit.id })
}

/** Same demo every time: a small seeded random generator. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`)
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)

async function user(p: { name: string; mobile: string; email: string }, hash: string, isPlatformAdmin = false) {
  return prisma.user.upsert({
    where: { mobile: p.mobile },
    update: { name: p.name, password: hash, isPlatformAdmin, isActive: true },
    create: { ...p, password: hash, isPlatformAdmin },
  })
}

interface DemoBuilding { name: string; totalFloors: number; unitsPerFloor: number; groundFloorUnits?: number; groundFloorCategory?: string; configuration: string; carpetAreaSqft: number }

async function demoSociety(spec: { code: string; name: string; address: string; seed: number; buildings: DemoBuilding[]; members: { userId: string; role: string }[] }) {
  const old = await prisma.society.findUnique({ where: { code: spec.code } })
  if (old) await prisma.society.delete({ where: { id: old.id } })
  const society = await prisma.society.create({
    data: {
      code: spec.code, name: spec.name, address: spec.address, city: 'Mumbai', state: 'Maharashtra', pincode: '400068',
      registrationNumber: `BOM/HSG/${1000 + spec.seed}/1998`, registrationDate: day('1998-06-15'),
      bankName: 'Saraswat Co-operative Bank', bankAccountName: spec.name, bankAccountNumber: '000000000000', bankIfsc: 'SRCB0000001',
      upiId: `${spec.code.toLowerCase()}@upi`, contactNumbers: '022 2800 0000',
    },
  })
  for (const m of spec.members) await prisma.societyMembership.create({ data: { ...m, societyId: society.id } })

  const db = prisma.$extends(scopedTo(society.id))
  const sid = society.id
  const r = rng(spec.seed)
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)]
  const person = () => `${pick(FIRST)} ${pick(LAST)}`
  const mobile = () => `98${String(Math.floor(r() * 1e8)).padStart(8, '0')}`
  const today = new Date()
  let certificateNo = 1
  let slotNo = 1

  for (const [index, b] of spec.buildings.entries()) {
    const building = await db.building.create({ data: { societyId: sid, name: b.name, totalFloors: b.totalFloors, sequence: index } })
    const planned = generateUnits(GeneratorSchema.parse({ ...b, prefixWithBuilding: true }))
    for (const p of planned) {
      const roll = r()
      const tenanted = p.category === 'FLAT' ? roll < 0.22 : roll < 0.6
      const vacant = !tenanted && r() < 0.06
      const unit = await db.unit.create({
        data: {
          societyId: sid, buildingId: building.id, unitNumber: p.unitNumber, floorNumber: p.floorNumber, category: p.category,
          configuration: p.configuration, carpetAreaSqft: p.carpetAreaSqft ?? (p.category === 'FLAT' ? b.carpetAreaSqft : 220 + Math.round(r() * 200)),
          builtupAreaSqft: Math.round((p.carpetAreaSqft ?? b.carpetAreaSqft) * 1.2),
          occupancy: tenanted ? 'TENANTED' : vacant ? 'VACANT' : 'OWNER_OCCUPIED',
          openingBalancePaise: r() < 0.18 ? Math.round(1500 + r() * 30000) * 100 : 0,
        },
      })

      // Owners: one or two, sharing a surname
      const surname = pick(LAST)
      const owners = r() < 0.55 ? [`${pick(FIRST)} ${surname}`, `${pick(FIRST)} ${surname}`] : [`${pick(FIRST)} ${surname}`]
      const noOwner = r() < 0.03
      if (!noOwner) {
        for (const [i, name] of owners.entries()) {
          await db.ownership.create({ data: { societyId: sid, unitId: unit.id, name, mobile: i === 0 ? mobile() : null, holderOrder: i + 1, fromDate: day(`${2000 + Math.floor(r() * 22)}-04-01`) } })
        }
      }

      // Share certificate: usually matches the owners; sometimes missing, sometimes not updated after a sale
      const certRoll = r()
      if (certRoll > 0.07) {
        const names = certRoll < 0.15 ? [person()] : owners
        const no = certificateNo++
        await db.shareCertificate.create({
          data: {
            societyId: sid, unitId: unit.id, certificateNo: String(no), holderNames: names, sharesCount: 5,
            distinctiveFrom: (no - 1) * 5 + 1, distinctiveTo: no * 5, issuedOn: day('1998-08-01'),
            lastUpdatedOn: day(`${2005 + Math.floor(r() * 19)}-0${1 + Math.floor(r() * 9)}-15`),
          },
        })
      }

      // Chain agreements: builder → first buyer, sometimes a resale; a copy is not always on file
      const links = 1 + (r() < 0.4 ? 1 : 0)
      if (r() > 0.08) {
        for (let s = 1; s <= links; s++) {
          await db.chainAgreement.create({
            data: {
              societyId: sid, unitId: unit.id, sequence: s, sellerNames: s === 1 ? 'Developer' : person(), buyerNames: s === links ? owners.join(', ') : person(),
              agreementDate: day(`${1996 + s * 6}-05-10`), registrationNo: `BDR-${Math.floor(r() * 9000) + 1000}`, hasCopy: r() > 0.2,
            },
          })
        }
      }
      if (r() > 0.25) await db.nomination.create({ data: { societyId: sid, unitId: unit.id, nomineeName: `${pick(FIRST)} ${surname}`, relationship: pick(['Son', 'Daughter', 'Spouse']), sharePercent: 100 } })

      // Tenants: most agreements current, some expiring this month, some already expired
      if (tenanted) {
        const t = r()
        const end = t < 0.15 ? addDays(today, -20 - Math.floor(r() * 120)) : t < 0.3 ? addDays(today, 5 + Math.floor(r() * 20)) : addDays(today, 60 + Math.floor(r() * 300))
        await db.rentAgreement.create({
          data: {
            societyId: sid, unitId: unit.id, tenantNames: person(), tenantMobile: mobile(), startDate: addDays(end, -330), endDate: end,
            registrationNo: `LL-${Math.floor(r() * 90000) + 10000}`, policeVerified: r() > 0.2, monthlyRentPaise: Math.round(18 + r() * 30) * 1000 * 100,
          },
        })
      }

      // Parking for about half the flats, with a car
      if (p.category === 'FLAT' && r() < 0.5) {
        const slot = await db.parkingSlot.create({ data: { societyId: sid, code: `P${slotNo++}`, location: pick(['Stilt', 'Podium', 'Open']), kind: 'CAR', covered: r() > 0.3 } })
        await db.parkingAllotment.create({ data: { societyId: sid, slotId: slot.id, unitId: unit.id, fromDate: day('2015-01-01') } })
        const reg = `MH0${1 + Math.floor(r() * 4)}${pick(['AB', 'CD', 'EF', 'GH', 'JK'])}${Math.floor(1000 + r() * 8999)}`
        await db.vehicle.create({ data: { societyId: sid, unitId: unit.id, kind: 'CAR', registrationNo: reg, makeModel: pick(['Maruti Swift', 'Hyundai Creta', 'Honda City', 'Tata Nexon', 'Toyota Innova']), slotId: slot.id } })
      }
    }
  }
  // A few unallotted slots
  for (let i = 0; i < 4; i++) await db.parkingSlot.create({ data: { societyId: sid, code: `P${slotNo++}`, location: 'Open', kind: 'CAR', covered: false } })

  // 21% under the old bye-laws, then the 12% limit of the 2026 Rules
  await db.interestRate.create({ data: { societyId: sid, fromDate: day('2020-04-01'), ratePercent: 21 } })
  await db.interestRate.create({ data: { societyId: sid, fromDate: day('2026-06-22'), ratePercent: 12 } })

  // Typical bill heads (rates a month, in paise), so a bill run can be tried straight away
  const head = (sequence: number, data: Omit<Prisma.BillHeadUncheckedCreateInput, 'societyId' | 'sequence'>) => db.billHead.create({ data: { societyId: sid, sequence, ...data } })
  const service = await head(1, { name: 'Service charges', purpose: 'SERVICE', method: 'FIXED', ratePaise: 180000 })
  await head(2, { name: 'Sinking fund', purpose: 'SINKING', method: 'PER_SQFT', ratePaise: 50, areaBasis: 'CARPET' })
  await head(3, { name: 'Repairs and maintenance fund', purpose: 'REPAIRS', method: 'PER_SQFT', ratePaise: 75, areaBasis: 'CARPET' })
  await head(4, { name: 'Water charges', purpose: 'WATER', method: 'BY_CATEGORY', rates: { FLAT: 30000, SHOP: 50000, OFFICE: 40000 } })
  await head(5, { name: 'Parking charges', purpose: 'PARKING', method: 'PER_PARKING_SLOT', ratePaise: 50000 })
  await head(6, { name: 'Non-occupancy charges', purpose: 'NON_OCCUPANCY', method: 'PERCENT_OF_HEADS', percent: 10, baseHeadIds: [service.id], onlyTenanted: true })

  // Three redevelopment offers to compare (sample terms; money in paise)
  await prisma.society.update({ where: { id: sid }, data: { redevMarketRatePaise: 2200000 } })
  const offer = (data: Omit<Prisma.RedevProposalUncheckedCreateInput, 'societyId'>) => db.redevProposal.create({ data: { societyId: sid, ...data } })
  await offer({
    developerName: 'Skyline Constructions', receivedOn: day('2026-09-12'), validUntil: day('2027-03-31'), status: 'SHORTLISTED',
    extraAreaMode: 'PERCENT', extraAreaPercent: 35, commercialExtraAreaPercent: 20, rentPerSqftPaise: 6500, rentMonths: 36, rentEscalationPercent: 10,
    corpusPerSqftPaise: 250000, shiftingPaise: 2500000, brokerageMonths: 1, parkingPerUnit: 1, constructionMonths: 36,
    delayPenaltyPaise: 2000000, bankGuaranteePaise: BigInt(150000000000), amenities: 'Two lifts per wing, gym, podium garden, solar water heating',
  })
  await offer({
    developerName: 'Harbour Realty', receivedOn: day('2026-10-03'), validUntil: day('2027-01-31'),
    extraAreaMode: 'PERCENT', extraAreaPercent: 40, rentPerSqftPaise: 5500, rentMonths: 42, rentEscalationPercent: 5,
    corpusPerSqftPaise: 150000, corpusOn: 'NEW', shiftingPaise: 2000000, brokerageMonths: 1, hardshipPaise: 10000000, parkingPerUnit: 1, constructionMonths: 42,
    delayPenaltyPaise: 1500000, bankGuaranteePaise: BigInt(100000000000), amenities: 'Clubhouse, swimming pool, EV charging',
  })
  await offer({
    developerName: 'Sai Developers', receivedOn: day('2026-11-20'), status: 'RECEIVED',
    extraAreaMode: 'BY_CONFIGURATION', newAreaByConfiguration: { '1BHK': 600, '2BHK': 850, '3BHK': 1250 }, commercialExtraAreaPercent: 15,
    rentPerSqftPaise: 7000, rentMonths: 30, rentEscalationPercent: 10, corpusPerSqftPaise: 200000, shiftingPaise: 3000000, brokerageMonths: 2,
    parkingPerUnit: 0.5, constructionMonths: 30, amenities: 'Stilt parking, one lift per wing',
  })
  return society
}

/** Redevelopment under way: the first steps done, most members in favour, some consents in. */
async function demoConsents(societyId: string) {
  const day = (n: number) => new Date(new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10))
  const steps: [string, number][] = [['papers', -60], ['first-notice', -45], ['first-meeting', -25], ['minutes', -18]]
  for (const [key, n] of steps) await prisma.redevStep.create({ data: { societyId, key, status: 'DONE', doneOn: day(n) } })
  await prisma.redevStep.create({ data: { societyId, key: 'consents', dueDate: day(20), note: 'Forms with the watchman for members to sign' } })
  const units = await prisma.unit.findMany({ where: { societyId, isActive: true }, orderBy: { unitNumber: 'asc' }, select: { id: true, owners: { where: { toDate: null }, orderBy: [{ holderOrder: 'asc' }, { createdAt: 'asc' }], select: { name: true } } } })
  await prisma.redevConsent.createMany({ data: units.map((u, i) => {
    const vote = i % 11 === 5 ? 'AGAINST' : i % 9 === 4 ? 'ABSENT' : 'FOR'
    const consent = vote === 'FOR' && i % 2 === 0 ? 'GIVEN' : vote === 'AGAINST' && i % 2 ? 'REFUSED' : 'PENDING'
    return { societyId, unitId: u.id, vote, votedOn: vote === 'ABSENT' ? null : day(-25), consent, consentOn: consent === 'PENDING' ? null : day(-10), givenBy: consent === 'PENDING' ? null : u.owners.map((o) => o.name).join(', ') || null }
  }) })
}

/** Members can sign in: one owner with a sign-in, notices, and complaints at every stage. */
async function demoMembers(societyId: string, memberId: string, office: { id: string; name: string }) {
  await prisma.society.update({ where: { id: societyId }, data: { memberLoginOn: true } })
  const flats = await prisma.unit.findMany({ where: { societyId, unitNumber: { in: ['A-101', 'A-102', 'B-201'] } }, orderBy: { unitNumber: 'asc' }, select: { id: true } })
  const [mine, next, other] = flats
  if (!mine || !next || !other) throw new Error('The demo units are not there')
  await prisma.ownership.updateMany({ where: { unitId: mine.id, holderOrder: 1, toDate: null }, data: { name: PEOPLE.member.name, mobile: PEOPLE.member.mobile } })
  await prisma.societyMembership.upsert({ where: { userId_societyId: { userId: memberId, societyId } }, update: { role: 'MEMBER', isActive: true }, create: { userId: memberId, societyId, role: 'MEMBER' } })
  const day = (n: number) => new Date(Date.now() - n * 86_400_000)
  for (const n of [
    { title: 'Water supply off on Sunday, 10 am to 2 pm', body: 'The overhead tanks will be cleaned on Sunday. Please store water for the morning.\n\nThe supply will be back by 2 pm.', status: 'PUBLISHED', publishedAt: day(2) },
    { title: 'Sinking fund contribution from next month', body: 'As decided in the annual general meeting, the sinking fund contribution changes from the next bill. The minutes are with the office for anyone who wants to read them.', status: 'PUBLISHED', publishedAt: day(20) },
    { title: 'Painting of the compound wall', body: 'Work starts next week. Please move two-wheelers away from the wall.', status: 'DRAFT', publishedAt: null },
  ]) await prisma.notice.create({ data: { ...n, societyId, createdById: office.id } })
  const complaint = async (n: number, unitId: string, data: { category: string; subject: string; details?: string; status: string; raisedBy: string }, reply?: string) => {
    const c = await prisma.complaint.create({ data: { ...data, societyId, unitId, number: `C/DEMO/${String(n).padStart(4, '0')}`, createdAt: day(12 - n), closedAt: data.status === 'DONE' ? day(1) : null } })
    if (reply) await prisma.complaintUpdate.create({ data: { societyId, complaintId: c.id, by: office.name, byId: office.id, fromOffice: true, text: reply, status: data.status, createdAt: day(1) } })
  }
  await complaint(1, mine.id, { category: 'LEAKAGE', subject: 'Water leaking from the bathroom ceiling', details: 'It started after the rain and is getting worse near the light.', status: 'IN_PROGRESS', raisedBy: PEOPLE.member.name }, 'The plumber will come on Saturday morning. Please keep the bathroom open.')
  await complaint(2, next.id, { category: 'LIFT', subject: 'Lift stops between floors', status: 'OPEN', raisedBy: 'Vijay Shah' })
  await complaint(3, other.id, { category: 'CLEANING', subject: 'Staircase not cleaned since Monday', status: 'DONE', raisedBy: 'Neha Mehta' }, 'Cleaned today, and the contractor has been told.')
}

async function main() {
  const hash = await bcrypt.hash(PASSWORD, 12)
  const platform = await user(PEOPLE.platform, hash, true)
  const secretary = await user(PEOPLE.secretary, hash)
  const treasurer = await user(PEOPLE.treasurer, hash)
  const auditor = await user(PEOPLE.auditor, hash)
  const member = await user(PEOPLE.member, hash)

  const shanti = await demoSociety({
    code: 'SHANTIKUNJ', name: 'Shanti Kunj Co-operative Housing Society Ltd.', address: 'Link Road, Dahisar (W)', seed: 7,
    members: [{ userId: secretary.id, role: 'SECRETARY' }, { userId: treasurer.id, role: 'TREASURER' }, { userId: auditor.id, role: 'AUDITOR' }],
    buildings: [
      { name: 'A', totalFloors: 7, unitsPerFloor: 4, groundFloorUnits: 3, groundFloorCategory: 'SHOP', configuration: '2BHK', carpetAreaSqft: 640 },
      { name: 'B', totalFloors: 5, unitsPerFloor: 4, configuration: '1BHK', carpetAreaSqft: 420 },
      { name: 'C', totalFloors: 4, unitsPerFloor: 2, groundFloorUnits: 2, groundFloorCategory: 'OFFICE', configuration: '3BHK', carpetAreaSqft: 980 },
    ],
  })
  await demoSociety({
    code: 'SAGARDARSHAN', name: 'Sagar Darshan CHS Ltd.', address: 'Carter Road, Bandra (W)', seed: 21,
    members: [{ userId: secretary.id, role: 'CHAIRMAN' }],
    buildings: [{ name: 'Main', totalFloors: 6, unitsPerFloor: 2, configuration: '3BHK', carpetAreaSqft: 1150 }],
  })
  await demoBilling(shanti.id, treasurer.id, 11)
  await demoAccounts(shanti.id, treasurer.id, auditor.id)
  await demoOffice(shanti.id, secretary.id)
  await demoMembers(shanti.id, member.id, secretary)
  await demoConsents(shanti.id)
  await prisma.user.update({ where: { id: secretary.id }, data: { lastSocietyId: shanti.id } })

  const units = await prisma.unit.count()
  console.log(`Seeded 2 societies, ${units} units. Users (mobile): platform ${platform.mobile}, secretary ${secretary.mobile}, treasurer ${treasurer.mobile}, auditor ${auditor.mobile}, member ${member.mobile}. Password: SEED_PASSWORD from .env (see .env.example)`)
}

main()
  .catch((err) => { console.error(err); process.exit(1) })
  .finally(() => prisma.$disconnect())
