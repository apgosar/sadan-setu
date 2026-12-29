# Design principles and quick map

Why the rules in `AGENTS.md` exist, and where each shared thing lives. When you add a shared thing, add its row here.

## Product shape

- **Many societies, one app.** A `Society` owns everything under it. A `User` (one mobile number) can be an office
  bearer of several societies through `SocietyMembership`; the session carries the society picked, and
  `/select-society` switches it. The platform admin creates societies and their first office bearer.
- **Roles per society**: Chairman, Secretary, Treasurer, Committee, Office staff, Auditor (read only). Member,
  developer and PMC logins come later and will be new roles plus their own pages, not changes to these.
- **Mobile first and installable**: the app is a PWA (`src/app/manifest.ts`, `public/sw.js`, icons from
  `scripts/make-icons.mjs`). Document uploads offer the camera directly.

## Keeping societies apart

`src/lib/tenancy.ts` defines `scopedTo(societyId)`, a Prisma extension that adds the society to every query of the
models in `SOCIETY_MODELS`: reads only see its rows, by-id updates and deletes of another society's row fail as
"not found", and creates are stamped with it whatever the caller passed. `tests/tenancy.test.ts` proves this against
a real database. Nested relation writes are outside the extension, so they are not used.

## The unit register

- One unit = one `Unit` row in a `Building`. Its records hang off it: `Ownership` (holder order, history by dates),
  `ShareCertificate` (+ `ShareTransfer` history), `Nomination`, `ChainAgreement`, `RentAgreement`, `ParkingAllotment`
  of a `ParkingSlot`, `Vehicle`, and `Document` files.
- Each record kind's fields, labels and validation are declared once in `record-kinds.ts`; the add/edit dialog
  (`RecordForm`) and the card list (`RecordSection`) are built from that, and `records.ts` writes them with the
  society's checks (a slot is allotted to one unit at a time, a current rent agreement makes the unit tenanted,
  certificate names change only through a transfer).
- `unitHealth()` turns a unit's records into warnings and into one colour per building-view mode (occupancy, dues,
  records). The dashboard, the building view, the units list filters and the unit page all read it, so they agree.

## Billing

- **Bill heads** (`BillHead`) are per society: per sq ft of a chosen area, fixed, by unit type, by configuration,
  per parking slot, a percentage of other heads (non-occupancy charges, only for units given on rent) or typed on
  each bill. Rates are a month; a quarterly bill charges three months. `computeLines()` in `lib/billing/heads.ts` is
  the only place a charge is worked out: the settings preview, the bill run and the tests all use it.
- **A bill run** (`BillRun`) is made as drafts for every unit, can be corrected (typed lines survive "Work out
  again"), and is then issued: numbered `B/26-27/0001` per financial year, and from then on unchangeable. Issued
  bills go out on WhatsApp one by one in the background (`after()`), each with its PDF.
- **The account** of a unit is worked out, never stored: `buildLedger()` in `lib/billing/ledger.ts` takes the dues
  brought forward, the issued bills and the recorded payments. Payments settle billed interest first, then the
  oldest charges. Interest is simple, a year, on what is unpaid after the due date plus grace days, never on
  interest; each bill carries the interest that has built up since the last one. `unitAccounts()` gives every
  unit's account at once for the dues list, the dashboard and the building view's dues colours.
- **Interest rates** are kept with the date each starts (`InterestRate`), so a new rate never changes earlier interest,
  and there is no interest before the first one. A rate can start only after the last issued bills. From
  `Society.interestCapFrom` (the 2026 Rules; the society sets the date) no day is charged above 12%, whatever was
  entered. `interestOn()` in `lib/billing/interest.ts` is the only place a rate is chosen.
- **What a head is for** (`BillHead.purpose`) lets `sharingWarnings()` compare how it is shared with the Maharashtra
  Rules of June 2026. It only warns: the registered bye-laws and the auditor decide.
- **Payments** keep their photo; Gemini reading (`lib/billing/reading.ts`) only fills in the form, the treasurer
  checks and saves. A reference already recorded is refused unless confirmed. A bounced cheque or a reversed payment
  keeps its receipt number, marked, and stops counting.

- **UPI code**: a bill's PDF and the unit's account show a code for exactly what is owed (`upiLink`, `qrPath`), drawn by
  the app itself. Its note carries the unit and the bill number, so the bank statement shows who paid.
- **Reminders** (`PaymentReminder`) go out when a person sends them from Dues, or every morning for a society that
  turned that on (`/api/cron/daily`). Each is kept, so a unit is not reminded twice within the gap.
- **The bank statement** (`BankEntry`) is loaded from the bank's Excel or CSV file, each line once. Only an equal amount
  **and** reference match by themselves; an equal amount near the date, a name or a unit number are suggestions that a
  person confirms.

## Reports

Every report and register is a `ReportTable` (columns, rows, notes) made by one function in `src/lib/reports/`, listed
in `REPORTS`. The page, the Excel file and the PDF come from the table, so a new report needs no screen of its own.

## Accounts and audit

- **One set of numbers.** Members' bills and payments are not copied into the accounts: `loadBooks()` in
  `src/lib/accounts/books.ts` works them into double entry from their own tables, beside the vouchers people make. So the
  books always agree with the units' accounts. Debit is positive, credit negative; each entry adds up to nil.
- **Accounts** (`Account`) start from `DEFAULT_CHART`. Those with a `systemKey` are posted to by the app: a bill head goes
  to the account of its purpose (sinking and repairs to their funds, not to income) unless the society chose another.
- **Opening balances** are the society's to enter. When they do not agree the difference is shown in every statement; it
  is never hidden in another account.
- **Vouchers** are not edited: cancelled with a reason, and made again. A year is **locked** after its audit
  (`Society.booksLockedTo`); `assertUnlocked` / `assertOpeningsUnlocked` guard every write that would change it, bills
  and payments included. A new write that affects the books must call one of them.
- No closing entries: income and expenses start from nil each 1 April and `balancesAt()` moves what is left over.
- **Audit points** are the one thing an auditor writes. The auditor's file is every report in `AUDIT_PACK` as one Excel file.

## The office: deadlines, letters, meetings

- **Deadlines** start from the standard list (`STANDARD_DEADLINES`), which the society picks from and can change. Doing a
  repeating one adds the next from its due date, not from the day it was done. Done ones stay as the record.
- **Letters** are a template filled in from the unit's records, a draft anyone in the office can change, and then an
  issued letter with a number (`L/26-27/0001`) that never changes; it can only be cancelled. A letter with a blank
  (`_____`) left in it cannot be issued, nor a no-dues certificate for a unit that owes.
- **Meetings**: notice periods and quorums are in one place (`meeting-rules.ts`). They warn; only holding a meeting
  without its quorum is refused, and then the meeting is adjourned with its agenda. Bye-laws can ask for more.
- **Registers** (members, shares, transfers, nominations, tenants, parking, vehicles, resolutions, letters) are reports
  made from the records, so there is no second book to keep.

## Members: sign-in, notices, complaints

- **A member is a current owner whose mobile is on record**, in a society that lets members sign in (off until the
  Chairman or Secretary turns it on). `src/lib/member/access.ts` reads that from the ownership records every time, so a
  sold flat closes the door by itself. The `MEMBER` seat is made at the first sign-in, never by hand.
- **The `view` permission means an office bearer.** Members have only `member`, and a role the app does not know is a member.
  A route that members can call uses `route('member', ...)` and checks the unit itself with `assertMayRead` / `assertMyUnit` /
  `mayReadDocument`; what is refused answers "not found". Nothing from before the day they owned the unit is shown.
- **Pages under `/my`** speak English or Marathi: the English text is the key (`tr`, `trAny` in `src/lib/i18n.ts`), so a new
  phrase must be added there before it compiles. Office pages are in English.
- **Notices** are drafts, then published (they no longer change), then withdrawn. The WhatsApp message carries the title only.

## Records that must not vanish

- A unit with a bill, a payment or a share certificate is never deleted, alone or with its building: `lib/units.ts`
  refuses, and so do the database's foreign keys (`onDelete: NoAction`). It is marked as **not in use** instead
  (`Unit.isActive`): no new bills, out of the building view, counts and comparisons, its account kept.
- A share certificate with a transfer history cannot be deleted; its status is set to Cancelled.
- **Change history** (`/history`) shows the audit log in plain words through `describeEntry()` in `lib/history.ts`.
  Pass `oldValues` as well as `newValues` to `audit()`, with the same field names, so it can show before and after.

## Redevelopment

- **A proposal** (`RedevProposal`) holds one developer's terms: extra area (a percentage, a fixed sq ft, or the new area
  for each configuration) on a chosen area basis, rent a sq ft a month with its months and yearly rise, corpus a sq ft
  on the existing or new area, shifting both ways, brokerage in months of rent, a hardship allowance, separate terms
  for shops and offices where they differ, parking, timeline, delay penalty and bank guarantee. Its papers are
  `Document` rows with `entityType: 'proposal'` and no unit.
- **The comparison** is worked out, never stored: `lib/redev/compare.ts` turns each offer into what every unit gets
  (`unitOutcome`) and the society's totals (`comparisonTable`, rows defined once in `COMPARISON_ROWS`). The screen,
  the PDF and the tests use the same functions. The extra area is valued at the society's market rate a sq ft when one
  is set; without it the area is compared in sq ft and the money in cash only.
- Anyone in the society can see proposals and the comparison; Chairman, Secretary and Committee change them and send
  the comparison PDF to office bearers on WhatsApp.
- **The legal steps** are a fixed list in `lib/redev/steps.ts` (from the Government's order of 30 September 2026, section
  79A); the database keeps only where the society is on each. When the law changes, change the wording there and add
  steps, but never rename a key. The screen always says that it is a guide to confirm with a lawyer.
- **Consent is counted against all members**, one for each unit in use, not only those present: `consentCount()` is the
  one place that counts. A consent keeps the names of who gave it, and stops counting when the owners change.

## Quick map

| Need | Use | File |
|---|---|---|
| Scoped database client | `ctx.db` (routes), `pageContext(permission)` (pages), `societyDb(id)` | `src/lib/route.ts`, `src/lib/context.ts`, `src/lib/db.ts` |
| Transaction | `transaction(db, fn)` | `src/lib/db.ts` |
| Who may do what | `can(role, permission)`, `canAccessPath` | `src/lib/authz.ts` |
| Roles and labels | `ROLES`, `ROLE_LABELS` | `src/lib/roles.ts` |
| Sign-in (password and WhatsApp code) | NextAuth providers, `requestLoginOtp` | `src/lib/auth.ts`, `src/lib/otp.ts` |
| Errors | `fail()`, `apiError()` | `src/lib/errors.ts`, `src/lib/api-error.ts` |
| Statuses, colours, labels | registries, `rentStatus`, `UNIT_COLOR_STATUS` | `src/lib/status.ts` |
| Unit record kinds | `RECORD_KINDS`, `recordSchema`, `parseDate` | `src/lib/record-kinds.ts` |
| Write unit records | `createRecord` / `updateRecord` / `deleteRecord` | `src/lib/records.ts` |
| Share certificate transfer | `recordTransfer` | `src/lib/share-transfer.ts` |
| The society's books, balances on a day | `loadBooks`, `balancesAt`, `movement` | `src/lib/accounts/books.ts` |
| Chart of accounts, locking a year | `DEFAULT_CHART`, `createAccount`, `lockBooks`, `assertUnlocked` | `src/lib/accounts/{chart,manage,lock}.ts` |
| Vouchers, audit points | `createVoucher`, `cancelVoucher`, `actOnAuditPoint` | `src/lib/accounts/` |
| Names of people by id | `peopleNames` | `src/lib/office-bearers.ts` |
| Unit warnings and colours | `unitHealth`, `UNIT_HEALTH_INCLUDE` | `src/lib/unit-health.ts` |
| Building view data | `loadBuildings(db)` | `src/lib/building-view.ts` |
| Building view (3D / table) | `BuildingViewer` | `src/components/building/` |
| Units list filters (and the dashboard cards that open them) | `UNIT_FILTERS`, `unitFilter` | `src/lib/unit-filters.ts` |
| Deleting units and buildings, units not in use | `deleteUnit`, `deleteBuilding`, `setUnitInUse`, `KEPT_RECORDS` | `src/lib/units.ts` |
| Change history in words | `describeEntry`, `HISTORY_GROUPS` | `src/lib/history.ts` |
| Building and unit generator | `generateUnits`, `UnitSchema` | `src/lib/structure.ts` |
| Excel import and template | `checkImport`, `runImport`, `importTemplate` | `src/lib/import.ts` |
| Documents (upload, read, attach to a record or a proposal) | `saveDocument`, `saveProposalDocument`, `readDocument`, `removeDocument` | `src/lib/documents.ts`, `src/lib/storage/` |
| Which papers belong on which record | `RECORD_KINDS[kind].documents`, `DOCUMENT_KINDS` | `src/lib/record-kinds.ts`, `src/lib/status.ts` |
| Upload dialog, file list | `UploadDocumentModal`, `DocumentList` | `src/components/records/` |
| Office bearers, new society | `addOfficeBearer`, `createSociety` | `src/lib/office-bearers.ts` |
| Billing periods and financial year | `periodFor`, `nextPeriod`, `financialYear`, `BILLING_CYCLES` | `src/lib/billing/periods.ts` |
| Interest: the rate on a day, the 12% limit | `interestOn`, `rateSteps`, `InterestTermSchema` | `src/lib/billing/interest.ts` |
| Adding and removing interest rates | `setInterestRate`, `removeInterestRate`, `assertNotBilled` | `src/lib/billing/rates.ts` |
| How the 2026 Rules share each charge | `HEAD_PURPOSES`, `sharingWarnings` | `src/lib/billing/sharing-rules.ts` |
| Bill heads: methods and working out a charge | `HEAD_METHODS`, `computeLines`, `HeadSchema` | `src/lib/billing/heads.ts` |
| A unit's account (bills, payments, interest) | `buildLedger`, `duesStatus` | `src/lib/billing/ledger.ts` |
| Every unit's account at once | `billingSettings`, `unitAccounts`, `unitAccount` | `src/lib/billing/accounts.ts` |
| Bill runs: make, correct, issue | `createRun`, `recalculateRun`, `updateBillLines`, `issueRun` | `src/lib/billing/runs.ts` |
| Who a bill goes to | `unitMobile`, `previewUnits` | `src/lib/billing/billable.ts` |
| Payments, receipts, bounced and reversed | `recordPayment`, `findDuplicate`, `setPaymentStatus` | `src/lib/billing/payments.ts` |
| Reading a payment photo (Gemini) | `storePaymentProof`, `readPaymentProof`, `suggestUnits` | `src/lib/billing/reading.ts` |
| Bill and receipt PDFs | `billPdf`, `receiptPdf` | `src/lib/billing/pdf.ts` |
| Sending bills and receipts on WhatsApp | `sendBill`, `queueRun`, `sendQueued`, `sendReceipt` | `src/lib/billing/send.ts` |
| UPI payment link and QR code | `upiLink`, `upiNote`, `isUpiId`; `qrPath`, `qrSvg` | `src/lib/billing/upi.ts`, `src/lib/billing/qr.ts` |
| Reminders of unpaid dues | `queueReminders`, `sendReminders`, `runAutomaticReminders` | `src/lib/billing/reminders.ts` |
| Bank statement: read, match, undo | `parseStatement`, `importStatement`, `autoMatch`, `updateBankEntry` | `src/lib/billing/bank.ts` |
| Which unit a payment is from | `rankUnits`, `hasUnitNumber` | `src/lib/billing/reading.ts` |
| Rows of an uploaded Excel or CSV file | `readRows`, `cellText` | `src/lib/sheet.ts` |
| Reports: the list, dates, loading one | `REPORTS`, `loadReport`, `reportDates` | `src/lib/reports/registry.ts` |
| A report as Excel or PDF | `reportsToExcel`, `reportPdf`, `tableHtml` | `src/lib/reports/excel.ts`, `src/lib/reports/pdf.ts` |
| A report on the screen | `ReportTable`, `ReportControls` | `src/components/reports/` |
| Daily job (called by Cloud Scheduler) | `POST /api/cron/daily` | `src/app/api/cron/daily/route.ts` |
| Registers | `REGISTER_REPORTS` | `src/lib/reports/registers.ts` |
| A unit's statement of account | `statementTable`, `statementPdf` | `src/lib/reports/statement.ts` |
| Deadlines, and the standard list | `createDeadline`, `actOnDeadline`, `deadlineStatus`, `STANDARD_DEADLINES` | `src/lib/office/deadlines.ts`, `standard-deadlines.ts` |
| Letters and their wording | `createLetter`, `actOnLetter`, `letterPdf`; `LETTER_KINDS` | `src/lib/office/letters.ts`, `letter-templates.ts` |
| Meetings: notice, quorum, agenda, papers | `meetingWarnings`, `quorumNeeded`; `actOnMeeting`; `meetingPdf` | `src/lib/office/meeting-rules.ts`, `meetings.ts`, `meeting-pdf.ts` |
| A small form in a dialog, from a list of fields | `FormModal` | `src/components/forms/FormModal.tsx` |
| Checking form input (blank = not given, dates, rupees) | `needed`, `optText`, `neededDay`, `neededMoney` ... | `src/lib/fields.ts` |
| Papers of a proposal, meeting, letter ... | `ATTACHABLE`, `saveAttachedDocument`; `AttachedDocuments` | `src/lib/documents.ts`, `src/components/records/AttachedDocuments.tsx` |
| Who is a member, and what they may open | `memberSocieties`, `enrolMember`, `assertMayRead`, `assertMyUnit`, `mayReadDocument` | `src/lib/member/access.ts` |
| Members' pages | `MemberPage`, `MyUnitCard`, `NewComplaint`, `ComplaintThread`; `myUnits`, `shownNotices`, `myComplaints` | `src/components/member/`, `src/lib/member/portal.ts` |
| English and Marathi | `tr`, `trAny`, `currentLang`, `LanguageSwitch` | `src/lib/i18n.ts`, `src/lib/i18n-server.ts` |
| Notices, complaints | `publishNotice`, `createComplaint`, `officeReply`, `memberReply` | `src/lib/member/notices.ts`, `complaints.ts` |
| First page of a role; the seat after signing in | `homePath`; `defaultSeat` | `src/lib/authz.ts`; `src/lib/seat.ts` |
| Redevelopment steps and consents | `REDEV_STEPS`, `consentCount`; `recordConsents`, `consentRegister`, `saveStep` | `src/lib/redev/steps.ts`, `src/lib/redev/consent.ts` |
| Sending back a PDF or Excel file | `fileResponse` | `src/lib/pdf/file-response.ts` |
| Billing screens | `BankEntries`, `UpiQr`, `BillingSetup`, `InterestRates`, `BillRuns`, `RunDetail`, `RecordPayment`, `PaymentsList`, `DuesList`, `UnitLedger` | `src/components/billing/` |
| Paise on screen | `formatPaise` | `src/lib/format.ts` |
| A unit's area on a basis (carpet, built-up, agreement) | `AREA_BASES`, `areaOf` | `src/lib/unit-area.ts` |
| Redevelopment: what each unit gets, the comparison table | `unitOutcome`, `compareOffers`, `comparisonTable`, `unitRows`, `COMPARISON_ROWS` | `src/lib/redev/compare.ts` |
| Redevelopment proposals: form, save, read back | `ProposalSchema`, `createProposal`, `offerTerms`, `loadOffers`, `compareUnits` | `src/lib/redev/proposals.ts` |
| Comparison PDF and sending it to the committee | `comparisonPdf`, `committee`, `sendComparison` | `src/lib/redev/share.ts` |
| Redevelopment screens | `ProposalsList`, `ProposalForm`, `UnitBreakdown`, `CompareView` | `src/components/redev/` |
| Letterhead and print styles of every PDF | `letterhead`, `page` | `src/lib/pdf/society-page.ts` |
| A PDF as a WhatsApp document | `pdfLink`, `requireTemplate` | `src/lib/whatsapp-pdf.ts` |
| Running numbers (bills, receipts) | `nextNumber`, `formatSerial` | `src/lib/numbering.ts` |
| Audit trail | `audit()` | `src/lib/audit.ts` |
| Rate limits | `uploadRateLimit`, `readingRateLimit` | `src/lib/rate-limit.ts` |
| WhatsApp | `sendWhatsApp`, `TEMPLATE_ENV` | `src/lib/whatsapp.ts` |
| Money | paise helpers | `src/lib/money.ts` |
| Dates and numbers on screen | `formatDate`, `formatCurrency` | `src/lib/format.ts` |
| Product name | `APP_NAME` | `src/lib/brand.ts` |
| Deploying to Google Cloud, with the database on Neon (image, build, migrations, secrets) | `deploy-cloudrun.ps1`, guide in `docs/DEPLOYMENT_GCP.md` | `Dockerfile`, `cloudbuild.yaml` |
| Security headers, build version | `headers()`, `NEXT_PUBLIC_APP_VERSION` / `_BUILD_SHA` | `next.config.ts`, `src/lib/version.ts` |
| Is it up? (public, no sign-in) | `GET /api/health` | `src/app/api/health/route.ts` |
| UI kit | `Button`, `TextField`, `Modal`, `Card`, `Tabs`, `Table`, `StatusBadge`, `StepBar`, `StatCard` (with `href`, the whole card is a link), `useToast`, `useConfirm` | `src/components/ui/` |
| Society screen styles | record cards, document rows, warnings, pickers, bill lines, amounts, payment entry, proposals and the comparison table | `src/styles/society.css` |

## Still to come (designed for)

- **Billing, later**: members paying online, delivery status from the Gupshup callback.
- **Members, later**: sign-in for tenants, and members sending in their own payment proof.
- **Redevelopment, later**: developer and PMC logins with document exchange, and versioned offers.
