import TopNav from '@/components/layout/TopNav'
import AccountsBoard from '@/components/accounts/AccountsBoard'
import BooksStart from '@/components/accounts/BooksStart'
import { balancesAt, loadBooks, yearStart } from '@/lib/accounts/books'
import { systemKeyOfPurpose } from '@/lib/accounts/chart'
import { can } from '@/lib/authz'
import { addDays, dayOf, financialYear, isoDay, utcDay } from '@/lib/billing/periods'
import { pageContext } from '@/lib/context'

/** The chart of accounts with what stands in each, and the way to the statements. */
export default async function AccountsPage() {
  const { db, role, society } = await pageContext()
  const [books, heads] = await Promise.all([loadBooks(db, society.id), db.billHead.findMany({ orderBy: { sequence: 'asc' } })])
  const today = dayOf(new Date())
  const canEdit = can(role, 'accounts')
  if (!books) return <><TopNav title="Accounts" subtitle={society.name} /><div className="admin-content"><BooksStart day={isoDay(yearStart(today))} canEdit={canEdit} /></div></>
  const at = balancesAt(books, today)
  const usual = (type: string, paise: number) => (type === 'ASSET' || type === 'EXPENSE' ? paise : -paise) || 0
  const accounts = books.accounts.map((a) => ({ id: a.id, name: a.name, type: a.type, heading: a.heading, systemKey: a.systemKey, moneyKind: a.moneyKind, isActive: a.isActive, openingPaise: usual(a.type, a.openingPaise), balancePaise: usual(a.type, at.get(a.id) ?? 0) }))
  const total = (test: (a: (typeof accounts)[number]) => boolean) => accounts.filter(test).reduce((s, a) => s + a.balancePaise, 0)
  const goesTo = (h: (typeof heads)[number]) => accounts.find((a) => (h.accountId ? a.id === h.accountId : a.systemKey === systemKeyOfPurpose(h.purpose)))!
  const first = yearStart(today)
  const years = [0, 1, 2, 3].map((n) => utcDay(first.getUTCFullYear() - n, 3)).filter((d) => d >= yearStart(books.start)).map((d) => ({ label: financialYear(d), from: isoDay(d), to: isoDay(addDays(utcDay(d.getUTCFullYear() + 1, 3), -1)) }))
  return (
    <>
      <TopNav title="Accounts" subtitle={society.name} />
      <div className="admin-content">
        <AccountsBoard accounts={accounts} heads={heads.map((h) => ({ id: h.id, name: h.name, accountId: goesTo(h).id, account: goesTo(h).name }))} start={isoDay(books.start)} lockedTo={books.lockedTo && isoDay(books.lockedTo)} lockDay={isoDay(addDays(first, -1))} years={years}
          summary={{ bankPaise: total((a) => a.moneyKind === 'BANK'), cashPaise: total((a) => a.moneyKind === 'CASH'), incomePaise: total((a) => a.type === 'INCOME'), expensePaise: total((a) => a.type === 'EXPENSE') }}
          differencePaise={books.differencePaise} canEdit={canEdit} canUnlock={can(role, 'manage')} />
      </div>
    </>
  )
}
