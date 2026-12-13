import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from './cn'
import { Figure } from './Figure'

interface StatCardProps {
  label: ReactNode
  value: string | number
  note?: ReactNode
  /** Any CSS colour or gradient for the top edge */
  accent?: string
  icon?: ReactNode
  /** The exact amount, shown on hover when `value` is a short one */
  exact?: string
  /** The whole card opens this page (the list behind the number) */
  href?: string
  /** `warning` when the number is something to act on */
  tone?: 'warning'
}

/** A headline number with a label. With `href` the whole card is a link to the rows behind the number. The value always fits the card (see Figure). */
export function StatCard({ label, value, note, accent, icon, exact, href, tone }: StatCardProps) {
  const className = cn('stat-card', href && 'stat-card-link', tone === 'warning' && 'stat-card-warning')
  const style = accent ? ({ '--accent-gradient': accent } as CSSProperties) : undefined
  const body = (
    <>
      <div className="stat-label">{label}</div>
      <Figure className="stat-value" title={exact}>{value}</Figure>
      {note && <div className="stat-sub">{note}</div>}
      {icon && <div className="stat-icon" aria-hidden="true">{icon}</div>}
    </>
  )
  return href ? <Link href={href} className={className} style={style}>{body}</Link> : <div className={className} style={style}>{body}</div>
}
