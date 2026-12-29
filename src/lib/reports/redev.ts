import { stepList, consentRegister } from '@/lib/redev/consent'
import { consentCount } from '@/lib/redev/steps'
import { REDEV_CONSENT, REDEV_STEP_STATUS, REDEV_VOTES } from '@/lib/status'
import { UNIT_COLUMNS } from './dues'
import type { ReportContext, ReportDef } from './registry'
import type { ReportColumn } from './table'

/** Redevelopment on paper: for the members' meeting, the lawyer and the Registrar. */

const GROUP = 'Redevelopment'

async function consents({ db, society }: ReportContext) {
  const rows = await consentRegister(db)
  const c = consentCount(rows, society.redevConsentPercent)
  return {
    columns: [...UNIT_COLUMNS, { key: 'vote', label: 'Vote' }, { key: 'votedOn', label: 'Voted on', format: 'date' }, { key: 'consent', label: 'Written consent' }, { key: 'consentOn', label: 'Consent dated', format: 'date' }, { key: 'note', label: 'Note' }] satisfies ReportColumn[],
    rows: rows.map((r) => ({ href: `/redevelopment/consent/${r.id}`, cells: {
      unit: r.unitNumber, member: r.member, vote: r.vote && REDEV_VOTES[r.vote].label, votedOn: r.votedOn, consent: r.changedOwner ? 'Owner changed, ask again' : REDEV_CONSENT[r.consent].label, consentOn: r.consentOn, note: r.note,
    } })),
    notes: [`${c.given} written consents of ${c.needed} needed (${society.redevConsentPercent}% of ${c.members}, one for each unit). In favour ${c.votedFor}, against ${c.votedAgainst}, refused ${c.refused}.`],
  }
}

async function steps({ db }: ReportContext) {
  const rows = await stepList(db)
  return {
    columns: [{ key: 'step', label: 'Step' }, { key: 'status', label: 'Status' }, { key: 'due', label: 'Due', format: 'date' }, { key: 'done', label: 'Done on', format: 'date' }, { key: 'note', label: 'Note' }] satisfies ReportColumn[],
    rows: rows.map((s) => ({ href: '/redevelopment/steps', cells: { step: `${s.stage}: ${s.title}`, status: REDEV_STEP_STATUS[s.status].label, due: s.dueDate, done: s.doneOn, note: s.note } })),
  }
}

export const REDEV_REPORTS: readonly ReportDef[] = [
  { key: 'redev-consent', title: 'Redevelopment consents', about: 'How each member voted, and the written consents', group: GROUP, takes: 'nothing', permission: 'view', load: consents },
  { key: 'redev-steps', title: 'Redevelopment steps', about: 'The legal steps, what is done and what is due', group: GROUP, takes: 'nothing', permission: 'view', load: steps },
]
