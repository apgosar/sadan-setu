<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Shell / Command Execution Rules

- All commands will run in PowerShell, so write commands in PowerShell-friendly syntax.

<!-- BEGIN:society-project-rules -->
# Sadan Setu project rules (read before changing code)

Sadan Setu is a multi-society app for co-operative housing societies: office bearers now, all members later (Maharashtra rules by
default). It is built from the parts of Neev CMS (`C:\AnkurGosar\friends-conman-system`) and keeps its rule: **one
implementation of every kind of thing**, held in place by a test/lint gate. The map of shared files, with the reasons,
is [`docs/DESIGN_PRINCIPLES.md`](docs/DESIGN_PRINCIPLES.md). Search `src/lib` and `src/components/ui` for an existing
helper **before** writing one.

## Always (enforced by `npm run lint:ci` and `npm test`)

**Societies are kept apart**
1. Every society-owned table has `societyId` and is listed in `SOCIETY_MODELS` (`src/lib/tenancy.ts`). Routes use
   `ctx.db` and pages `pageContext(...).db`: the scoped client that adds the signed-in user's society to every query.
   The plain `prisma` client is only for sign-in, switching society and the platform pages.
2. The scope does not reach nested relation writes: create child rows with their own model's `create`, never
   `unit.update({ data: { owners: { create } } })`.

**UI**
3. Screens come from the kit in `src/components/ui` (`@/components/ui`). Feedback is `useToast()` / `useConfirm()` /
   `Alert`; never `alert()` / `confirm()`.
4. Classes only, from `src/styles/` (`tokens.css`, `components.css`, `utilities.css`, `responsive.css`, `building.css`,
   `society.css`). No fixed inline styles, hex colours or `<style>` blocks in components. A new colour is a token.
5. Mobile first: every screen works at 390, 820 and 1440 px with no sideways scroll. Check with `scripts/visual-check.mjs`.
6. Pages are server components; client files never import `@/lib/db` or `@/lib/auth`. Rows go to the client through `plain()`.

**Wording and data**
7. Errors: `apiError(kind, message?)` / `throw fail(kind, message?)`. Plain words, sentence case, says what to do, no
   trailing full stop, never internals.
8. The client calls the API only through `fetchJson` / `jsonRequest` / `errorMessage`.
9. Dates and numbers through `src/lib/format.ts`; status names and colours only from `src/lib/status.ts`.
10. Unit records (owners, certificates, nominations, chain agreements, rent agreements, vehicles, parking) are defined
    once in `src/lib/record-kinds.ts` and written only through `src/lib/records.ts`. What a unit "needs" (warnings,
    building-view colours, list filters) comes only from `unitHealth()` in `src/lib/unit-health.ts`.
11. Names on a share certificate change only through a recorded transfer (`src/lib/share-transfer.ts`), so the
    history stays.

**Server**
12. Every API route is `route(permission, handler)`. Who may do what is decided only by `can()` in `src/lib/authz.ts`;
    never compare role names. Validate with zod.
13. Money is in paise (`...Paise` Int columns), arithmetic through `src/lib/money.ts`. Bill heads and rates are per
    society: nothing hard-coded.
14. Writes that must succeed together use `transaction(db, fn)` from `src/lib/db.ts`. Every change is `audit()`ed.
15. Logging is `logger` (pino). No `console.*` in `src`.
16. Database changes need a migration (`npx prisma migrate dev --name …`); never edit one that has shipped. New
    environment variables go in `.env.example`, `.env.production.example` and `src/lib/env.ts`.
17. **WhatsApp (Gupshup / Meta) templates** never start or end with a variable (`{{1}}`), even followed only by
    punctuation: Meta rejects them. Begin with static text and end with a static sentence.

## Before you say a change is done

```powershell
npx tsc --noEmit
npm run lint:ci
npm test            # with TEST_DATABASE_URL set, the integration tests run too
```

If you changed anything visual, run `scripts/visual-check.mjs` and look at the phone and tablet screenshots. Do not
raise the lint warning ceiling or skip a test to get green.

## Working rules

- New components, helpers, tokens, statuses and messages go in the shared place first; add a row to the quick map in
  `docs/DESIGN_PRINCIPLES.md` in the same change.
- If a rule gets in the way, change the rule (and the docs and the check) on purpose, in its own commit.
- Do not delete a file because it looks unused: some are loaded by convention (`route.ts`, `page.tsx`, `proxy.ts`,
  `manifest.ts`, `public/sw.js`).
- Keep changes focused.
<!-- END:society-project-rules -->
