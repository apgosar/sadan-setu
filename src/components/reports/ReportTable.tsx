import Link from 'next/link'
import { Card, EmptyRow, Table, Td, cn } from '@/components/ui'
import { cellText, isNumeric, totalsOf, type ReportTable as Report } from '@/lib/reports/table'

/** Any report or register on the screen: its rows, its totals and its notes (lib/reports/table.ts). */
export default function ReportTable({ table, limit }: { table: Report; limit?: number }) {
  const totals = totalsOf(table)
  const label = table.columns.findIndex((c) => !c.total)
  const rows = limit ? table.rows.slice(0, limit) : table.rows
  return (
    <Card flush>
      <Table stack className={cn(table.columns.length > 8 && 'report-wide')}>
        <thead><tr>{table.columns.map((c) => <th key={c.key} className={cn(isNumeric(c) && 'text-right')}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={table.columns.length}>{table.empty ?? 'Nothing to show'}</EmptyRow>}
          {rows.map((r, i) => (
            <tr key={i} className={cn(r.kind && 'report-group')}>
              {table.columns.map((c, j) => {
                const text = cellText(c, r.cells[c.key])
                return (
                  <Td key={c.key} label={c.label} lead={j === 0} className={cn(isNumeric(c) && 'text-right amount', (!text || (isNumeric(c) && Number(r.cells[c.key]) === 0)) && j > 0 && 'report-blank')}>
                    {j === 0 && r.href ? <Link href={r.href} className="font-semibold">{text}</Link> : text}
                  </Td>
                )
              })}
            </tr>
          ))}
          {totals && (
            <tr className="report-total">
              {table.columns.map((c, j) => <Td key={c.key} label={c.label} lead={j === 0} className={cn(isNumeric(c) && 'text-right amount', j !== label && !c.total && 'report-blank')}>{j === label ? 'Total' : c.total ? cellText(c, totals[c.key]) : ''}</Td>)}
            </tr>
          )}
        </tbody>
      </Table>
      {limit !== undefined && table.rows.length > limit && <p className="text-xs text-muted p-4">Showing the first {limit} of {table.rows.length} rows. The Excel file has all of them.</p>}
      {!!table.notes?.length && <div className="text-xs text-muted p-4">{table.notes.map((n) => <p key={n}>{n}</p>)}</div>}
    </Card>
  )
}
