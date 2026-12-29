import { Tabs } from '@/components/ui'

/** The three parts of redevelopment */
export default function RedevTabs({ active }: { active: 'proposals' | 'steps' | 'consent' }) {
  return (
    <div className="mb-4">
      <Tabs label="Redevelopment" active={active} items={[
        { id: 'proposals', label: 'Proposals', href: '/redevelopment' }, { id: 'steps', label: 'Legal steps', href: '/redevelopment/steps' }, { id: 'consent', label: 'Members\' consent', href: '/redevelopment/consent' },
      ]} />
    </div>
  )
}
