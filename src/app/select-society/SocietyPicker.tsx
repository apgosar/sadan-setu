'use client'

import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { errorMessage, fetchJson, jsonRequest } from '@/lib/client/api'
import { Alert, cn } from '@/components/ui'

interface Choice { id: string; name: string; city: string; role: string }

export default function SocietyPicker({ choices, current }: { choices: Choice[]; current: string | null }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function choose(id: string) {
    setBusy(id); setError('')
    try {
      await fetchJson('/api/session/society', jsonRequest('POST', { societyId: id }))
      router.push('/dashboard')
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(null)
    }
  }

  return (
    <div className="flex dir-col gap-2">
      {error && <Alert variant="danger">{error}</Alert>}
      {choices.map((c) => (
        <button key={c.id} type="button" className={cn('choice-row', c.id === current && 'is-current')} disabled={!!busy} onClick={() => choose(c.id)}>
          <span className="min-w-0">
            <span className="choice-title truncate">{c.name}</span>
            <span className="choice-meta">{c.city} · {c.role}{c.id === current ? ' · current' : ''}</span>
          </span>
          <ChevronRight aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
