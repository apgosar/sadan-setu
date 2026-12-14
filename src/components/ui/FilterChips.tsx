'use client'

import type { ReactNode } from 'react'
import { Button } from './Button'
import { cn } from './cn'

export interface ChipOption<T extends string = string> { value: T; label: ReactNode }

/**
 * A row of mutually exclusive filter buttons with a label: Channel: [All] [Email] [WhatsApp].
 * `scroll`: for a long row; on a phone it stays one line and scrolls sideways in its own strip instead of wrapping.
 */
export function FilterChips<T extends string>({ label, options, value, onChange, scroll }: { label: string; options: ChipOption<T>[]; value: T; onChange: (v: T) => void; scroll?: boolean }) {
  return (
    <div className={cn('row gap-2', scroll && 'chips-scroll')} role="group" aria-label={label} data-scroll={scroll || undefined}>
      <span className="text-sm text-muted">{label}:</span>
      {options.map((o) => (
        <Button key={o.value} size="sm" variant={value === o.value ? 'primary' : 'secondary'} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</Button>
      ))}
    </div>
  )
}
