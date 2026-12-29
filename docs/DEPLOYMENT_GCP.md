# Putting Sadan Setu on Google Cloud

The app runs on **Cloud Run**, with **Neon** (PostgreSQL) for the data, a private **Cloud Storage** bucket for documents,
payment photos and the PDFs sent on WhatsApp, and **Secret Manager** for passwords and keys. Cloud Run and Neon both
sleep when nobody uses them, so there is no fixed monthly charge.

Everything is in **Singapore** (`asia-southeast1` at Google, `ap-southeast-1` at Neon). Neon has no Mumbai region, and a
page makes several database calls: with the app beside the database only one trip crosses the sea, not one per call.

One script does the first deploy and every one after it: [`deploy-cloudrun.ps1`](../deploy-cloudrun.ps1). It only
creates what is missing, so it is safe to run again.

## Before the first deploy (you)

1. **A Google Cloud project with billing on.** Create one at <https://console.cloud.google.com/projectcreate>
   (suggested id: `sadan-setu`) and link a billing account to it.
2. **A Neon project.** At <https://console.neon.tech> create a project (suggested name: `sadan-setu`) in the region
   **AWS Asia Pacific (Singapore)**. The region cannot be changed later. Then choose **Connect**, show the password, and
   copy the connection string (it starts with `postgresql://`). Treat it like a password: do not put it in a file here, an
   e-mail or a chat.
3. **The Google Cloud SDK** (`gcloud`) on this computer, signed in with `gcloud auth login`. Docker is not needed: the
   image is built in Cloud Build.
4. **Commit your changes.** The image is named after the commit, so what runs can always be traced to the code.

## Deploy

```powershell
.\deploy-cloudrun.ps1 -AdminMobile 98XXXXXXXX -AdminName "Your Name"
```

It asks once for the Neon connection string and keeps it in Secret Manager, as two secrets: `DATABASE_URL` goes through
Neon's pooler (the app), `DATABASE_URL_DIRECT` does not (the migrations). To change it later, set
`$env:NEON_DATABASE_URL` before a run.

The first run takes about 10-20 minutes, most of it the build. At the end it prints the site's address,
`https://sadan-setu-<number>.asia-southeast1.run.app`.

**First sign-in:** your mobile number and the generated password, which only Secret Manager holds:

```powershell
gcloud secrets versions access latest --secret=sadan-setu-ADMIN_PASSWORD --project=sadan-setu
```

Then, as the platform admin, add the society and its first office bearer on the **Platform** page. That office bearer
adds the rest on **Office bearers**, and fills in the units from the Excel template on the **Import** page.

The demo data (`npm run db:seed`) is for development only and refuses to run in production.

## Every later deploy

Commit, then run the same command (the `-AdminMobile` part is no longer needed):

```powershell
.\deploy-cloudrun.ps1
```

It builds the current commit, applies new database migrations, deploys, and checks `/api/health`, which reports the
running version and build.

## Turning on WhatsApp and payment reading

Set the values in the PowerShell window, then deploy. They are stored in Secret Manager (a value given again replaces
the old one) and are never printed:

```powershell
$env:GEMINI_API_KEY = "<key from Google AI Studio>"
$env:GUPSHUP_API_KEY = "<Gupshup API key>"
$env:GUPSHUP_SOURCE = "91XXXXXXXXXX"          # the WhatsApp business number, digits only
$env:GUPSHUP_APP_NAME = "<Gupshup app name>"
$env:GUPSHUP_TEMPLATE_LOGIN_OTP = "<template id>"
$env:GUPSHUP_TEMPLATE_MAINTENANCE_BILL = "<template id>"
$env:GUPSHUP_TEMPLATE_PAYMENT_RECEIPT = "<template id>"
$env:GUPSHUP_TEMPLATE_PAYMENT_REMINDER = "<template id>"
$env:GUPSHUP_TEMPLATE_SOCIETY_NOTICE = "<template id>"
$env:GUPSHUP_TEMPLATE_REDEV_COMPARISON = "<template id>"
.\deploy-cloudrun.ps1
```

The wording of the templates to submit to Gupshup is in [`src/lib/whatsapp.ts`](../src/lib/whatsapp.ts).

Until these are set: payment photos are still kept but the details are typed in by hand; WhatsApp messages are only
simulated, and nobody, members included, can sign in with a WhatsApp code: only the platform admin, who has a password, can sign in.

## The daily job (reminders)

A society can have dues reminders sent by themselves each morning (Bill heads and settings > Billing settings). That
needs something to call the app once a day. Set it up once, after a deploy, with Google's Cloud Scheduler (three jobs
are free):

```powershell
gcloud services enable cloudscheduler.googleapis.com --project=sadan-setu
$site = gcloud run services describe sadan-setu --region=asia-southeast1 --project=sadan-setu --format="value(status.url)"
$secret = gcloud secrets versions access latest --secret=sadan-setu-CRON_SECRET --project=sadan-setu
gcloud scheduler jobs create http sadan-setu-daily --schedule="7 10 * * *" --time-zone="Asia/Kolkata" --uri="$site/api/cron/daily" --http-method=POST --headers="Authorization=Bearer $secret" --location=asia-southeast1 --project=sadan-setu
```

It runs at 10:07 each morning. A second call on the same day sends nothing again.

## Your own address (sadansetu.in)

- **Cloud Run domain mapping** (no extra charge): Cloud Run > Domain mappings > Add mapping, pick the `sadan-setu` service
  and `app.sadansetu.in`, then add the DNS records it shows at your domain registrar. Google gives it a certificate.
  Google offers this in Singapore (not in Mumbai), but still calls it a preview and does not recommend it for production.
- **A global external Application Load Balancer** with a serverless network endpoint group: what Google recommends for
  production, with a fixed monthly charge.

Do not put Firebase Hosting in front: it removes every cookie except one named `__session`, so nobody could stay signed in.

Then deploy again with the new address, so sign-in works on it:

```powershell
.\deploy-cloudrun.ps1 -AppUrl https://app.sadansetu.in
```

## Backups: before the first real society

Neon can take the database back to an earlier moment, but how far back depends on the plan (December 2026):

| Neon plan | Goes back | Space | Cost |
|---|---|---|---|
| Free | 6 hours | 1 GB per project | $0 |
| Launch | up to 7 days (set it in the project's settings) | pay per GB | pay for what you use, no monthly minimum |

Free is right for trying the app. **Move to Launch before a real society's records go in**: a mistake noticed the next
morning is already too old for Free. The connection string stays the same.

## What it costs (roughly)

Check the current prices on [Neon's](https://neon.com/pricing) and Google Cloud's pricing pages:

| Part | What drives the cost |
|---|---|
| Neon Free | Nothing. The database stops until the next month if it uses up 100 compute hours or 5 GB of traffic |
| Neon Launch | $0.106 per compute hour while awake, $0.35 per GB stored a month, plus the restore history |
| Cloud Run | Only while it serves requests (and while WhatsApp messages are going out); has a free monthly amount |
| Cloud Storage | Per GB stored: documents and photos |
| Artifact Registry | Per GB of images; the script keeps the last 5 and deletes older ones after 30 days |
| Cloud Build | Per build minute, after the free minutes each month |

The first page after a quiet spell takes a few seconds longer, while Cloud Run and the database wake up.

## Where things are

| What | Where |
|---|---|
| The image | `Dockerfile` (Node, Chromium for the PDFs, fonts for the rupee sign and Devanagari) |
| The cloud build | `cloudbuild.yaml`, and `.gcloudignore` (what is not uploaded) |
| Security headers, build version | `next.config.ts` |
| The database | Neon console, project `sadan-setu` |
| Health check | `GET /api/health` (`src/app/api/health/route.ts`) |
| Logs | Cloud Run > `sadan-setu` > Logs, in the Google Cloud console |
| Secrets | Secret Manager, named `sadan-setu-<NAME>` |
