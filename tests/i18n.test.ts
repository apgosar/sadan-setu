import { describe, expect, it } from 'vitest'
import { isLang, tr, trAny } from '@/lib/i18n'
import { COMPLAINT_KINDS, COMPLAINT_STATUS, PAYMENT_STATUS } from '@/lib/status'

describe('Marathi', () => {
  const labels = [...COMPLAINT_KINDS.map((k) => k.label), ...Object.values(COMPLAINT_STATUS).map((s) => s.label), PAYMENT_STATUS.BOUNCED.label, PAYMENT_STATUS.REVERSED.label]
  it.each(labels)('has a word for "%s", which members see', (label) => expect(trAny('mr', label)).not.toBe(label))
  it('keeps English when asked, and for what it does not know', () => {
    expect(tr('en', 'Bills')).toBe('Bills')
    expect(tr('mr', 'Bills')).toBe('बिले')
    expect(trAny('mr', 'toString')).toBe('toString')
    expect(isLang('fr')).toBe(false)
  })
})
