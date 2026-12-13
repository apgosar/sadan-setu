import type { NextRequest } from 'next/server'
import type { ZodType } from 'zod'
import { Prisma } from '@prisma/client'
import { apiError, apiServerError } from '@/lib/api-error'
import { HttpError, fail, kindForStatus } from '@/lib/errors'
import { requireRole, type GuardUser } from '@/lib/guard'
import type { Permission } from '@/lib/authz'
import { parseBody } from '@/lib/validate'
import { societyDb, type SocietyDb } from '@/lib/db'

/** Domain errors that already carry an HTTP status and a message written for people. */
const isStatusError = (err: unknown): err is Error & { status: number } => {
  if (!(err instanceof Error)) return false
  const status = (err as Error & { status?: unknown }).status
  return typeof status === 'number' && status >= 400 && status < 500
}

export interface RouteContext<P> {
  req: NextRequest
  user: GuardUser
  /** The database as seen by the user's society: every query is limited to it (lib/tenancy.ts). */
  db: SocietyDb
  params: P
  /** Reads and validates the JSON body; a bad body answers 400 with the first problem and the per-field details. */
  body: <T>(schema: ZodType<T>) => Promise<T>
}

/**
 * The one shape of an API route: check the caller's permission in their society, hand over the society-scoped
 * database, the typed params and a validated body, and turn anything thrown into the standard error response:
 *
 *   export const POST = route('records', async ({ db, user, params, body }) => {
 *     const data = await body(schema)
 *     const unit = await db.unit.findUnique({ where: { id: params.id } })
 *     if (!unit) throw fail('notFound', 'Unit not found')
 *     return Response.json({ success: true, data: unit })
 *   })
 *
 * Unexpected errors are logged and answered with the generic server message (never err.message).
 */
export function route<P = Record<string, never>>(permission: Permission, handler: (ctx: RouteContext<P>) => Promise<Response>) {
  return async (req: NextRequest, props?: { params: Promise<P> }): Promise<Response> => {
    const guard = await requireRole(permission)
    if ('error' in guard) return guard.error
    try {
      const params = (props ? await props.params : {}) as P
      const body = async <T>(schema: ZodType<T>): Promise<T> => {
        const parsed = await parseBody(req, schema)
        if (parsed.error) throw parsed.error // a ready-made 400 response
        return parsed.data as T
      }
      return await handler({ req, user: guard.user, db: societyDb(guard.user.societyId), params, body })
    } catch (err) {
      if (err instanceof Response) return err
      if (err instanceof HttpError) return apiError(err.kind, err.message)
      if (isStatusError(err)) return apiError(kindForStatus(err.status), err.message)
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2025') return apiError('notFound') // update/delete of a row that is not there (or not in this society)
        if (err.code === 'P2002') return apiError('conflict', 'That already exists. Use a different number or name')
      }
      return apiServerError(err, `${req.method} ${req.nextUrl.pathname}`)
    }
  }
}

export { HttpError, fail }
