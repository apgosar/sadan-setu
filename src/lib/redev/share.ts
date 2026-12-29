import { z } from 'zod'
import { audit } from '@/lib/audit'
import type { SocietyDb } from '@/lib/db'
import { fail } from '@/lib/errors'
import { formatDate, formatNumber } from '@/lib/format'
import { logger } from '@/lib/logger'
import { renderHtmlToPdf } from '@/lib/pdf/renderer'
import { e, letterhead, page, type SocietyRow } from '@/lib/pdf/society-page'
import { ROLE_LABELS } from '@/lib/roles'
import { REDEV_COMPARISON_TEMPLATE, sendWhatsApp } from '@/lib/whatsapp'
import { pdfLink, requireTemplate } from '@/lib/whatsapp-pdf'
import { compareOffers, comparisonTable, formatValue, problems, UNIT_GROUPS, unitRows, type CompareUnit, type OfferTerms, type UnitGroup } from './compare'
import { compareUnits, loadOffers } from './proposals'

/** The comparison as a PDF for the committee meeting, and sending it to the office bearers on WhatsApp. */

const money = (paise: number) => formatValue(paise, 'money')
const GROUP_VALUES = UNIT_GROUPS.map((g) => g.value) as [UnitGroup, ...UnitGroup[]]
export const parseGroup = (v: string | null | undefined): UnitGroup => (GROUP_VALUES.includes(v as UnitGroup) ? (v as UnitGroup) : 'ALL')

export const ComparisonRequestSchema = z.object({
  ids: z.array(z.string().min(1)).min(2, 'Choose at least two proposals to compare').max(5, 'Compare at most five proposals at a time'),
  group: z.enum(GROUP_VALUES).default('ALL'),
})

export const SendComparisonSchema = ComparisonRequestSchema.extend({
  membershipIds: z.array(z.string().min(1)).min(1, 'Choose who to send it to'),
})

// Print styles of the comparison only (wide tables, landscape)
const STYLE = `
  table.cmp { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 10px; }
  table.cmp.fixed { table-layout: fixed; }
  table.cmp.fixed th:first-child { width: 22%; }
  table.cmp th, table.cmp td { border: 1px solid #d1d5db; padding: 3px 6px; vertical-align: top; }
  table.cmp thead th { background: #f3f4f6; text-align: left; }
  table.cmp td.num { text-align: right; white-space: nowrap; }
  table.cmp tr.section td { background: #e5e7eb; font-weight: bold; }
  table.cmp tr.strong td { font-weight: bold; }
  table.cmp td.best { background: #dcfce7; font-weight: bold; }
  .small { font-size: 10px; color: #4b5563; }
  .break { page-break-before: always; }
`

function comparisonHtml(society: SocietyRow, offers: OfferTerms[], units: CompareUnit[], group: UnitGroup) {
  const rate = society.redevMarketRatePaise
  const comparison = compareOffers(offers, units, rate)
  const table = comparisonTable(comparison, units, group, rate)
  const groupLabel = UNIT_GROUPS.find((g) => g.value === group)!.label.toLowerCase()
  const head = `<tr><th></th>${offers.map((o) => `<th>${e(o.developerName)}</th>`).join('')}</tr>`
  const body = table.rows.map(({ row, shown, best }, n) => {
    const sectionRow = n === 0 || table.rows[n - 1].row.section !== row.section ? `<tr class="section"><td colspan="${offers.length + 1}">${e(row.section)}</td></tr>` : ''
    const cells = shown.map((v, i) => `<td class="${row.format === 'text' ? '' : 'num'}${best.has(i) ? ' best' : ''}">${e(v)}</td>`).join('')
    return `${sectionRow}<tr class="${row.strong ? 'strong' : ''}"><td>${e(row.label)}</td>${cells}</tr>`
  }).join('')

  const rows = unitRows(comparison, units, group, rate)
  const valueLabel = rate ? 'Total benefit' : 'Cash'
  const unitHead = `<tr><th>Unit</th><th>Area today</th>${offers.map((o) => `<th>${e(o.developerName)}: new area</th><th>${valueLabel}</th>`).join('')}</tr>`
  const unitBody = rows.map((r) => `<tr><td>${e(r.unit.label)}${r.unit.configuration ? ` · ${e(r.unit.configuration)}` : ''}</td><td class="num">${r.existingSqft ? formatNumber(r.existingSqft) : '—'}</td>${r.cells.map((o, i) =>
    o.existingSqft > 0
      ? `<td class="num">${formatNumber(o.newSqft)}</td><td class="num${r.best.has(i) ? ' best' : ''}">${money(rate ? o.totalPaise : o.cashPaise)}</td>`
      : '<td class="num">—</td><td class="num">—</td>').join('')}</tr>`).join('')
  const left = problems(comparison, units)

  return page('Redevelopment comparison', `
    ${letterhead(society)}
    <h2>REDEVELOPMENT PROPOSALS: COMPARISON</h2>
    <p class="small">Prepared on ${formatDate(new Date())} · ${e(groupLabel)} (${table.unitCount} units) · ${rate ? `extra area valued at ${money(rate)} a sq ft` : 'extra area not valued in rupees'}.
    Averages are per unit; the best figure in each row is shaded. Worked out from the terms entered for each proposal: check them against the developers' offer letters before deciding.</p>
    <table class="cmp fixed"><thead>${head}</thead><tbody>${body}</tbody></table>
    ${left.length ? `<p class="small">Not worked out: ${e(left.join('; '))}.</p>` : ''}
    <h2 class="break">UNIT BY UNIT</h2>
    <table class="cmp"><thead>${unitHead}</thead><tbody>${unitBody}</tbody></table>
    <div class="sign"><span>Areas in sq ft.</span><span>For <strong>${e(society.name)}</strong><br><br>Hon. Secretary</span></div>
  `, STYLE)
}

export async function comparisonPdf(db: SocietyDb, societyId: string, ids: string[], group: UnitGroup) {
  const [society, offers, units] = await Promise.all([db.society.findUnique({ where: { id: societyId } }), loadOffers(db, ids), compareUnits(db)])
  if (!society) throw fail('notFound', 'Society not found')
  if (offers.length < 2) throw fail('invalid', 'Choose at least two proposals to compare')
  const pdf = await renderHtmlToPdf(comparisonHtml(society, offers, units, group), { landscape: true, margin: '16px' })
  return { pdf, fileName: `Redevelopment_comparison_${formatDate(new Date()).replaceAll('/', '-')}.pdf`, society, offers }
}

/** The society's office bearers, for choosing who gets the comparison. */
export async function committee(db: SocietyDb) {
  const rows = await db.societyMembership.findMany({
    where: { isActive: true, toDate: null, role: { not: 'MEMBER' } },
    select: { id: true, role: true, designation: true, user: { select: { name: true, mobile: true } } },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map((m) => ({ id: m.id, name: m.user.name, mobile: m.user.mobile || null, role: m.designation || ROLE_LABELS[m.role as keyof typeof ROLE_LABELS] || m.role }))
}

/** Sends the comparison PDF to the chosen office bearers, one by one. Returns what happened for each. */
export async function sendComparison(db: SocietyDb, actor: { societyId: string; userId: string }, input: z.infer<typeof SendComparisonSchema>) {
  requireTemplate(REDEV_COMPARISON_TEMPLATE)
  const people = (await committee(db)).filter((m) => input.membershipIds.includes(m.id))
  if (people.length === 0) throw fail('invalid', 'Choose who to send it to')
  const { pdf, fileName, society, offers } = await comparisonPdf(db, actor.societyId, input.ids, input.group)
  const link = await pdfLink(actor.societyId, pdf)
  const results: { name: string; status: 'SENT' | 'SIMULATED' | 'NO_MOBILE' | 'FAILED' }[] = []
  for (const p of people) {
    if (!p.mobile) { results.push({ name: p.name, status: 'NO_MOBILE' }); continue }
    try {
      const r = await sendWhatsApp({
        to: p.mobile,
        templateName: REDEV_COMPARISON_TEMPLATE,
        message: `Redevelopment comparison for ${society.name}`,
        templateBodyParams: [String(offers.length), society.name],
        documentHeaderUrl: link,
        documentHeaderFilename: fileName,
      })
      results.push({ name: p.name, status: r.status === 'simulated' ? 'SIMULATED' : 'SENT' })
    } catch (err) {
      logger.warn({ err: err instanceof Error ? err.message : 'unknown' }, 'Redevelopment comparison not sent')
      results.push({ name: p.name, status: 'FAILED' })
    }
  }
  await audit({ societyId: actor.societyId, userId: actor.userId, entityType: 'redevComparison', entityId: input.ids.join(','), action: 'sent on WhatsApp', newValues: { proposals: input.ids, group: input.group, to: results } })
  return results
}
