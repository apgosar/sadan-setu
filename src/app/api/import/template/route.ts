import { route } from '@/lib/route'
import { importTemplate } from '@/lib/import'

export const GET = route('manage', async () => {
  const buffer = await importTemplate()
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="society-units-template.xlsx"',
    },
  })
})
