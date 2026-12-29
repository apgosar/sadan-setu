/**
 * The accounts a housing society starts with. Those with a `systemKey` are the ones the app posts bills and members'
 * payments to by itself. Names, headings and extra accounts are the society's to change. Pure and client-safe.
 */
export const ACCOUNT_TYPES = [
  { value: 'ASSET', label: 'Asset (what the society has)' },
  { value: 'LIABILITY', label: 'Liability (what it owes)' },
  { value: 'FUND', label: 'Capital or fund' },
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSE', label: 'Expense' },
] as const
export type AccountType = (typeof ACCOUNT_TYPES)[number]['value']
export const ACCOUNT_TYPE_NAMES: Record<string, string> = { ASSET: 'Assets', LIABILITY: 'Liabilities', FUND: 'Capital and funds', INCOME: 'Income', EXPENSE: 'Expenses' }
/** On the balance sheet: it carries over from year to year, and can have an opening balance */
export const isLasting = (type: string) => type === 'ASSET' || type === 'LIABILITY' || type === 'FUND'

export interface ChartAccount { name: string; type: AccountType; heading?: string; systemKey?: string; moneyKind?: 'BANK' | 'CASH' }

export const DEFAULT_CHART: readonly ChartAccount[] = [
  { name: 'Members\' share capital', type: 'FUND', heading: 'Share capital', systemKey: 'SHARE_CAPITAL' },
  { name: 'Reserve fund', type: 'FUND', heading: 'Reserve and other funds', systemKey: 'RESERVE' },
  { name: 'Sinking fund', type: 'FUND', heading: 'Reserve and other funds', systemKey: 'SINKING' },
  { name: 'Repairs and maintenance fund', type: 'FUND', heading: 'Reserve and other funds', systemKey: 'REPAIRS' },
  { name: 'Major repairs fund', type: 'FUND', heading: 'Reserve and other funds', systemKey: 'MAJOR_REPAIRS' },
  { name: 'Income and expenditure account', type: 'FUND', heading: 'Income and expenditure account', systemKey: 'SURPLUS' },

  { name: 'Education and training fund', type: 'LIABILITY', heading: 'Collected for others', systemKey: 'EDUCATION' },
  { name: 'Election fund', type: 'LIABILITY', heading: 'Collected for others', systemKey: 'ELECTION' },
  { name: 'Deposits from members', type: 'LIABILITY', heading: 'Deposits' },
  { name: 'Expenses payable', type: 'LIABILITY', heading: 'Current liabilities' },
  { name: 'TDS payable', type: 'LIABILITY', heading: 'Current liabilities' },

  { name: 'Bank account', type: 'ASSET', heading: 'Cash and bank balances', systemKey: 'BANK', moneyKind: 'BANK' },
  { name: 'Cash in hand', type: 'ASSET', heading: 'Cash and bank balances', systemKey: 'CASH', moneyKind: 'CASH' },
  { name: 'Fixed deposits', type: 'ASSET', heading: 'Investments' },
  { name: 'Dues from members', type: 'ASSET', heading: 'Current assets', systemKey: 'MEMBERS' },
  { name: 'Deposits given', type: 'ASSET', heading: 'Current assets' },
  { name: 'Prepaid expenses', type: 'ASSET', heading: 'Current assets' },
  { name: 'TDS receivable', type: 'ASSET', heading: 'Current assets' },
  { name: 'Furniture and equipment', type: 'ASSET', heading: 'Fixed assets' },

  { name: 'Service charges', type: 'INCOME', systemKey: 'SERVICE' },
  { name: 'Water charges collected', type: 'INCOME', systemKey: 'WATER' },
  { name: 'Lift charges collected', type: 'INCOME', systemKey: 'LIFT' },
  { name: 'Insurance and lease rent collected', type: 'INCOME', systemKey: 'INSURANCE' },
  { name: 'Parking charges', type: 'INCOME', systemKey: 'PARKING' },
  { name: 'Property tax collected', type: 'INCOME', systemKey: 'PROPERTY_TAX' },
  { name: 'Non-occupancy charges', type: 'INCOME', systemKey: 'NON_OCCUPANCY' },
  { name: 'Interest from members', type: 'INCOME', systemKey: 'MEMBER_INTEREST' },
  { name: 'Interest from banks', type: 'INCOME' },
  { name: 'Transfer fees and premium', type: 'INCOME' },
  { name: 'Other income', type: 'INCOME', systemKey: 'OTHER' },

  ...['Salaries and wages', 'Security', 'Housekeeping', 'Electricity', 'Water', 'Lift maintenance', 'Repairs and maintenance', 'Property tax', 'Insurance', 'Audit fees', 'Legal and professional fees', 'Printing, postage and office expenses', 'Meeting expenses', 'Bank charges', 'Depreciation', 'Other expenses']
    .map((name): ChartAccount => ({ name, type: 'EXPENSE' })),
]

/** The account a bill head's charges go to when none is chosen: by its purpose; an unknown one is other income */
export const systemKeyOfPurpose = (purpose: string | null | undefined) => (purpose && DEFAULT_CHART.some((a) => a.systemKey === purpose) ? purpose : 'OTHER')
