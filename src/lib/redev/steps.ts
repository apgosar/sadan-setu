/**
 * The steps of redeveloping a society's building in Maharashtra, in order, as understood from published summaries of the
 * Government's order of 30 September 2026 under section 79A (it replaced the one of 4 July 2019). A guide to keep track,
 * not legal advice: the screen says so, and each society's lawyer decides. Client-safe. A key is stored, so never rename one.
 */
export interface RedevStepDef { key: string; stage: string; title: string; about: string }

export const REDEV_STEPS: readonly RedevStepDef[] = [
  { key: 'papers', stage: 'Prepare', title: 'Collect the society\'s papers', about: 'Conveyance or deemed conveyance, property card, approved plans, members\' register, share certificates and the structural audit report.' },
  { key: 'first-notice', stage: 'Prepare', title: 'Give notice of the special general meeting', about: 'At least 14 clear days before the meeting, with the subject of redevelopment on the agenda.' },
  { key: 'first-meeting', stage: 'Decide', title: 'Hold the special general meeting', about: 'Two-thirds of the members must be present. Redevelopment needs the votes of at least 51% of all members, not only of those present. Voting is by show of hands, or by secret ballot when one-fifth of the members ask for it in writing.' },
  { key: 'minutes', stage: 'Decide', title: 'Send the minutes to every member', about: 'Keep proof that each member got them.' },
  { key: 'consents', stage: 'Decide', title: 'Collect written consents', about: 'From the members who voted in favour. Record them under Members\' consent.' },
  { key: 'consultant', stage: 'Decide', title: 'Appoint the architect or project consultant', about: 'With their fees and scope in writing.' },
  { key: 'feasibility', stage: 'Choose the developer', title: 'Get the feasibility report', about: 'What can be built, and what members can expect. Place it before the members.' },
  { key: 'tender', stage: 'Choose the developer', title: 'Invite bids', about: 'At least three bids. A committee member, or a relative of one, cannot be the developer.' },
  { key: 'compare', stage: 'Choose the developer', title: 'Compare the bids', about: 'Add each offer under Proposals and share the comparison.' },
  { key: 'officer', stage: 'Choose the developer', title: 'Ask the Registrar for an Authorised Officer', about: 'The Registrar decides within 14 days of the proposal.' },
  { key: 'selection-notice', stage: 'Choose the developer', title: 'Give notice of the meeting to choose the developer', about: 'At least 14 clear days before the meeting.' },
  { key: 'selection-meeting', stage: 'Choose the developer', title: 'Hold the meeting to choose the developer', about: 'Valid only with the Authorised Officer present. It is video recorded at the society\'s cost, and nobody can vote by proxy. Two-thirds must be present and 51% of all members must agree.' },
  { key: 'registrar-papers', stage: 'Choose the developer', title: 'File the papers with the Registrar', about: 'Published summaries differ on the time allowed (14 days or one month). Work to 14 days unless your lawyer says otherwise.' },
  { key: 'agreement', stage: 'Agree', title: 'Register the development agreement', about: 'With the areas, rent, corpus, timeline and penalties settled, and the power of attorney limited to what is needed.' },
  { key: 'guarantee', stage: 'Agree', title: 'Get the bank guarantee', about: 'For the amount in the agreement. The order no longer fixes it at 20% of the cost.' },
  { key: 'permissions', stage: 'Agree', title: 'Building permission and RERA registration', about: 'Approved plans, commencement certificate and the project\'s RERA number, from the developer.' },
  { key: 'paaa', stage: 'Agree', title: 'Register each member\'s agreement for the new home', about: 'The permanent alternate accommodation agreement. Members vacate only after theirs is registered.' },
  { key: 'vacate', stage: 'Build', title: 'Members vacate', about: 'Rent, shifting charges and corpus paid as agreed, and the handover of each flat noted.' },
  { key: 'plinth', stage: 'Build', title: 'Plinth or foundation certificate', about: 'The time to finish counts from here.' },
  { key: 'completion', stage: 'Build', title: 'Building completed, with the occupation certificate', about: 'Within two years of the plinth certificate, or three in exceptional cases.' },
  { key: 'possession', stage: 'Build', title: 'Members get their new homes', about: 'Possession letters, parking and final payments.' },
  { key: 'new-members', stage: 'Build', title: 'Make the new flat holders members', about: 'Within three months.' },
]
export const stepTitle = (key: string) => REDEV_STEPS.find((s) => s.key === key)?.title ?? key

/** What a step shows today */
export const stepState = (s: { status: string; dueDate: string | null }, today: string) => (s.status === 'TODO' && s.dueDate && s.dueDate < today ? 'OVERDUE' : s.status)

/** The consents needed: the percent of all members, rounded up to a whole member */
export const consentsNeeded = (members: number, percent: number) => Math.ceil((members * percent) / 100)

export interface ConsentRow { vote: string | null; consent: string; changedOwner: boolean }
/** A consent counts while its owner is still the owner */
export function consentCount(rows: ConsentRow[], percent: number) {
  const given = rows.filter((r) => r.consent === 'GIVEN' && !r.changedOwner)
  const needed = consentsNeeded(rows.length, percent)
  return {
    members: rows.length, needed, given: given.length, short: Math.max(needed - given.length, 0),
    refused: rows.filter((r) => r.consent === 'REFUSED').length,
    votedFor: rows.filter((r) => r.vote === 'FOR').length, votedAgainst: rows.filter((r) => r.vote === 'AGAINST').length,
    /** Consents from members not recorded as voting in favour */
    withoutVote: given.filter((r) => r.vote !== 'FOR').length,
    ownerChanged: rows.filter((r) => r.changedOwner).length,
  }
}
