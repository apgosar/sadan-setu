import type { FormField } from '@/components/forms/FormModal'
import { MEETING_KINDS } from '@/lib/office/meeting-rules'

/** The form of a meeting's plan: used to add one and to change it */
export const MEETING_FIELDS: readonly FormField[] = [
  { key: 'kind', label: 'Kind of meeting', type: 'select', required: true, options: MEETING_KINDS.map((k) => ({ value: k.value, label: k.label })) },
  { key: 'title', label: 'Title', placeholder: '28th annual general meeting', hint: 'Blank = the kind of meeting' },
  { key: 'meetingDate', label: 'Date', type: 'date', required: true, half: true },
  { key: 'startTime', label: 'Time', type: 'time', required: true, half: true },
  { key: 'venue', label: 'Where', required: true },
  { key: 'noticeDate', label: 'Notice sent on', type: 'date', half: true, hint: 'Fill in when it goes out' },
  { key: 'membersTotal', label: 'Members entitled to attend', type: 'number', half: true, hint: 'Blank = counted from the records' },
]
