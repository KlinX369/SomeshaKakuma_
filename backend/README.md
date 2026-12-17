# Backend configuration

For the product MVP overview, role workflows, local run instructions, and provider credential guide, see the repository [README](../README.md). This file keeps backend-specific setup and operational details.

## Course-material AI assistant

Course Q&A uses an OpenAI-compatible embeddings and chat API. Configure these values in the backend environment; do not put API keys in frontend configuration:

```env
AI_API_KEY=<provider key>
AI_EMBEDDING_MODEL=<embedding model>
AI_CHAT_MODEL=<chat model>
AI_EMBEDDING_DIMENSIONS=1536
AI_BASE_URL=<optional OpenAI-compatible API URL>
ATLAS_VECTOR_INDEX_NAME=course_material_vector
AI_TRANSCRIPTION_MODEL=whisper-1
```

`AI_API_KEY` may instead be supplied as `OPENAI_API_KEY` or `OPENROUTER_API_KEY`. OpenAI is used at its standard API endpoint unless `AI_BASE_URL` is set; when only an OpenRouter key is configured, the service selects its OpenAI-compatible base URL. Set `AI_EMBEDDING_DIMENSIONS` to the exact output dimension of the selected embedding model. AutoLessons needs chat configuration only; material indexing and school-material vector Q&A also need embeddings.

For OpenRouter with DeepSeek chat, obtain an OpenRouter API key and configure it only in the backend environment (never in frontend variables):

```env
AI_API_KEY=<OpenRouter API key>
AI_BASE_URL=https://openrouter.ai/api/v1
AI_CHAT_MODEL=deepseek/deepseek-v3.2
AI_CHAT_FALLBACK_MODELS=openrouter/free
AI_EMBEDDING_MODEL=openai/text-embedding-3-small
AI_EMBEDDING_DIMENSIONS=1536
```

For local Docker Compose, these values belong in `backend/.env`, which Compose loads for the backend container. For a hosted deployment, add them to the backend service's secret/environment settings.

When `AI_BASE_URL` points to OpenRouter, `OPENROUTER_API_KEY` takes precedence over the generic and OpenAI key variables. `AI_CHAT_FALLBACK_MODELS` is optional and defaults to `openrouter/free`; configured fallbacks must be OpenRouter's `openrouter/free` router or model IDs ending in `:free`. If you want all chat calls to stay free rather than only failing over to a free model, set `AI_CHAT_MODEL=openrouter/free` as well. If DeepSeek remains the primary model, successful primary calls may still be billed.

OpenRouter's embedding model ID is `openai/text-embedding-3-small` (1536 dimensions); the service also recognizes the unprefixed legacy alias for this model. If embeddings fail, learner/course RAG logs the failure and continues with lexical lesson retrieval so chat generation can still run, with lower retrieval quality. Free model availability, rate limits, context limits, and answer quality can vary, so this is best-effort failover rather than a production uptime guarantee. The Atlas vector index must still match the dimensions used by any vector embeddings. Never paste API keys into source control, frontend configuration, or chat.

Individual learner Ask AI conversations are stored in MongoDB under the authenticated learner account. Conversation history is scoped to the learner and, for course assistants, to the enrolled course; deleting a chat removes its stored messages.

### Setup and credential locations

1. Create an API project at [OpenAI Platform](https://platform.openai.com/) or an OpenAI-compatible provider. Create a server-side API key in that provider's API-key settings, enable billing/usage limits, then set it as `AI_API_KEY` in the backend deployment environment. Choose an embedding model and chat model that your key can access; AutoLessons, summaries, flashcards, and image extraction use the chat model. Keep keys out of frontend variables, source files, browser storage, and logs.
2. In [MongoDB Atlas](https://cloud.mongodb.com/), create a database user under **Security → Database Access** and configure **Network Access** for the backend's egress IPs. Put the resulting connection string in the backend's `MONGO_URI`; do not expose the database password or allow unrestricted public access in production.
3. Use an Atlas cluster that supports Atlas Vector Search. In **Data Services → Atlas Search**, create a Vector Search index for the database collection `materialchunks`. The index name must match `ATLAS_VECTOR_INDEX_NAME`, and its vector dimensions must exactly match `AI_EMBEDDING_DIMENSIONS`. The example below uses 1536 dimensions; change both settings together if the chosen embedding model returns a different size.
4. For video transcripts, select a transcription model supported by the configured API provider and set `AI_TRANSCRIPTION_MODEL`. The provider key must have access to that model. Use a multimodal chat model if instructors need image text extraction.
5. Configure the Brevo transactional email API with `BREVO_API_KEY` and a verified `BREVO_SENDER_EMAIL`; optionally set `BREVO_SENDER_NAME` and `SUPPORT_EMAIL`. Email templates use the SomeshaKakuma logo at `/web-app-manifest-512x512.png` on `FRONTEND_URL`; set `EMAIL_BRAND_LOGO_URL` to override that image URL. All OTPs, password-reset codes, security notices, invitations, reminders, and report attachments use the Brevo HTTPS API; old Mailjet and Gmail settings are not used. Generate a unique `JWT_SECRET` of at least 32 characters for authentication. Keep credentials in the backend host's secret manager; never commit real credentials.

Authenticated school administrators and instructors can check non-secret AI configuration at `GET /api/ai/status`. General AI requests use the configured OpenAI-compatible provider and return an explicit configuration/provider error when unavailable; they never return mock answers. `AI_CREDITS_EXHAUSTED` means the provider account has no remaining balance or has reached its billing limit, and requires restoring provider billing before AI requests can succeed; it is distinct from a temporary rate limit. Uploaded school materials can be PDF, image, video, or text files, and instructors may also type/paste text documents directly. Protected material previews render on the student and instructor pages without requiring a download.

Staff and administrator accounts require email OTP verification on an untrusted device. Choosing to trust a device stores only a hash of a random device token in MongoDB; the browser receives it as an HTTP-only cookie. Clearing that cookie or signing in from another browser/device requires OTP again. Student sign-in intentionally skips staff OTP. Sessions have a 12-hour maximum lifetime and an inactivity timeout selectable as 10, 15, or 30 minutes. In production, serve the frontend and backend over HTTPS and configure the backend CORS allowlist (`FRONTEND_URL`/`FRONTEND_URLS`) for the exact frontend origins.

OTP delivery is limited to five messages per account in a rolling hour, with a one-minute resend cooldown; verification is also rate-limited by source IP. For trusted devices, browsers must accept credentialed cookies. Production frontends and APIs should use HTTPS and preferably a same-site domain/reverse proxy; browsers may block third-party cookies when the frontend and API are on unrelated sites, which makes the browser request OTP again even though the device record exists.

### OTP and registration troubleshooting on Render

The frontend must be built with `VITE_BACKEND_URL` set to the Render API origin, and then redeployed; Vite embeds this value at build time. The backend must allow the exact Vercel site origin in `FRONTEND_URL`/`FRONTEND_URLS`, and `BACKEND_URL` must be the public HTTPS API origin. A wrong frontend API URL causes network/CORS failures, while an HTTP 400 response from `/api/auth/register` means the request reached the backend and failed input validation. Registration validation requires a valid email and a password of 8–128 characters containing uppercase, lowercase, a digit, and a symbol. The API returns the failed field and reason in `errors`; the registration page now displays those details instead of only “Validation failed.”

OTP email is sent by the backend, not Vercel. In Render, set `BREVO_API_KEY` and `BREVO_SENDER_EMAIL`; the sender address must be verified in Brevo. `BREVO_SENDER_NAME` and `SUPPORT_EMAIL` are optional. OTP messages for registration, login, resend, and password reset are persisted in MongoDB's email outbox and delivered asynchronously, so a slow Brevo connection does not hold the authentication response open. OTP values are encrypted in the outbox using `EMAIL_OUTBOX_ENCRYPTION_KEY`, or `JWT_SECRET` when the optional key is not configured. Keep the chosen key stable while queued messages remain. The worker retries delivery failures and prioritizes authentication messages. Review Render logs for `[EMAIL_OUTBOX_ERROR]`, `[EMAIL_OUTBOX_WORKER_ERROR]`, `[REGISTER_EMAIL_QUEUE_ERROR]`, `[LOGIN_EMAIL_QUEUE_ERROR]`, `[RESEND_OTP_QUEUE_ERROR]`, or `[FORGOT_PASSWORD_QUEUE_ERROR]`; never put credentials in the frontend or paste them into logs/support requests.

An outbox-worker database error means the backend cannot reach MongoDB Atlas; check the Atlas Network Access allowlist, database credentials, and the backend's outbound connectivity. The outbox and announcement scheduler retry transient Mongo connection resets briefly; persistent resets still require Atlas/Render network diagnosis. An OTP delivery error means the queue was accepted but Brevo could not be reached or rejected the request; check Brevo's API key, verified sender, and backend outbound HTTPS connectivity. A successful authentication response means the code was queued, not that Brevo has delivered it. Registration, login, resend, and reset keep their OTP limits and verification behavior. Password-reset requests keep the same generic response for existing and unknown addresses to prevent account enumeration. Google-only accounts can use the same reset flow with the email address linked to Google; resetting adds password authentication without removing Google sign-in. Codes expire after ten minutes, are limited to five attempts, and resend requests have a one-minute cooldown and five-per-hour limit. Configure a verified sending domain with SPF, DKIM, and DMARC for reliable delivery.

School administrators can invite additional school administrators from **User Management → Create User → School administrator**. Invitees receive a one-time password-setup link that expires after 48 hours; only the token hash is stored. The school logo can be uploaded from **School Settings** as PNG, JPEG, or WebP (up to 2 MB), or set to a trusted HTTPS image URL.

Organization administrators can edit their own school's profile, code, contact details, email domain, academic calendar, and primary school-administrator identity. A code change requires explicit confirmation and uniqueness validation. **Resend credentials** rotates the school administrator password, invalidates existing sessions, and reports email delivery status; the new password is shown once to the organization administrator when delivery fails or succeeds.

School administrators can import existing rosters from **User Management → Import spreadsheet**. Upload one `.xlsx` workbook or `.csv` file (maximum 10 MB), choose Students or Staff, review/edit the suggested column mapping, and run validation before confirming account creation. The importer accepts at most 5,000 data rows, 100 columns, and 5,000 characters per cell. Student files require full name, admission number, class, stream, guardian name, and guardian phone; optional date values should use `YYYY-MM-DD`. Class and stream names must match records already configured in that school. Staff files require full name, email, and one of `instructor`, `finance`, `librarian`, or `academic`. Duplicate admission numbers/emails and invalid rows are reported and skipped. Valid student rows save the student and enrollment together in a MongoDB transaction, including compulsory-subject enrollment. Students receive a generated school login email and one-time password-setup links through supplied email/SMS contacts; plaintext passwords are not generated or included in student import responses or CSV downloads. Email links expire after 48 hours, and **Resend setup link** invalidates previously queued links. The student list and dashboard counts refresh after a successful import. Staff imports retain their existing credential-delivery behavior. Uploaded staging files are removed after each preview or validation/import request.

Physical library requests are visible to school administrators and librarians under **Library → Reservations**. Approving a request atomically issues an available copy and creates a loan; declining records a reason and notifies the student. The student can also see the decision and feedback under **My requests**.

For local development, `npm run dev` forces `NODE_ENV=development`; the backend
uses only `http://localhost:5173` for redirects, allows
`http://localhost:5173` and `http://127.0.0.1:5173` for CORS, and uses
`http://localhost:5000` for its public callback/API origin. These local values
intentionally ignore `FRONTEND_URL`, `FRONTEND_URLS`, and `BACKEND_URL` in
`backend/.env`, preventing a local login or OAuth callback from returning to a
deployed frontend. Production deployments continue to use those environment
variables. For local Google OAuth, also authorize
`http://localhost:5000/auth/google/callback` in the development OAuth client.

The backend listens only on its configured `PORT` (5000 by default locally).
Development restarts send `SIGTERM` to the previous backend process before
starting the replacement, allowing the operating system to release its listener.
If another service owns port 5000, startup fails with an actionable error rather
than terminating that service or switching ports. On Windows, inspect a
listener with
`Get-NetTCPConnection -LocalPort 5000 -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess`.
If port 5000 is occupied by a project-owned process, stop/restart that process
through its usual backend or Docker Compose workflow before starting another
instance. For local Google OAuth, authorize
`http://localhost:5000/auth/google/callback` in the development OAuth client.

Create an Atlas Vector Search index on the `materialchunks` collection. Use the configured dimensions and include the three filter paths:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 1536, "similarity": "cosine" },
    { "type": "filter", "path": "schoolId" },
    { "type": "filter", "path": "classSubjectId" },
    { "type": "filter", "path": "materialId" }
  ]
}
```

If the vector index has a different name or dimension, update the matching environment values. Course files are indexed when an instructor saves them as material. Students can retrieve context only from published materials belonging to subjects they are enrolled in.

Course file study tools also support PNG, JPEG, and WebP image text extraction, plus MP4/WebM audio transcription. Image extraction requires a multimodal chat model; video transcription uses `AI_TRANSCRIPTION_MODEL` (default `whisper-1`). The AI indexing pipeline currently accepts files up to 30 MB, with images limited to 10 MB. On successful indexing it stores a short summary and flashcards on the material. The per-file student assistant retrieves excerpts only from the selected published material; student access is checked against enrolled subjects.

AutoLessons accepts a readable PDF syllabus, extracts its text, and asks the configured chat model to propose an ordered chapter/subtopic outline. Instructors review and can edit the outline before saving or publishing it; scanned PDFs without extractable text need OCR before upload. The app does not automatically publish generated content unless the instructor chooses to do so.

## Platform subscriptions and finance

The System Admin dashboard includes **Plans & Payments**, **Tenant Licenses**, and **Platform Finance**. Set monthly, yearly, and lifetime KES prices for both institutions and organizations, then enable public checkout. Each purchase stores its price at request time; later price edits do not change existing requests. Legacy tenants without a license record remain active as complimentary lifetime tenants, and direct System Admin provisioning remains a complimentary override.

Purchase approval creates the tenant administrator invitation and a license. Monthly and yearly terms use calendar-month and calendar-year expiry dates; lifetime licenses do not expire. Renewals require an exact match to the currently configured price, a unique payment reference, and explicit confirmation that the provider statement was checked. Renewing a frozen or expired tenant reactivates access with a new term starting at payment verification; renewing an active tenant extends its unexpired term.

The reminder scheduler checks every five minutes and emails active System Admins once per Nairobi calendar day during the seven days before expiry and again on the expiry date. The System Admin must manually freeze overdue access from **Tenant Licenses**; expiry alone does not freeze a tenant. Freezing blocks authenticated API and Socket.IO access but leaves tenant records and uploaded files intact. After payment is verified, selecting the paid plan and recording its receipt or bank reference renews and unfreezes the tenant.

Daraja STK checkout is limited to 150,000 KES per request. For more expensive plans, record the external payment and verify it against the bank/provider statement before approval or renewal. The public pricing page displays configured prices; users choose the billing period during checkout.

Public license checkout has a separate System Admin sales switch: set all six plan prices, enable **Public checkout active** under **Plans & Payments**, and save. If the purchase page says checkout is paused, the switch is off in the database; restarting the frontend will not enable it. The selected plan must also have a valid amount. `MPESA_ENV` defaults to `sandbox` when omitted, so STK requests in that mode are provider tests and do not charge real customers. To collect live payments, Safaricom must enable the production Daraja app and the backend must be configured with its production credentials and `MPESA_ENV=production`; then test the callback and settlement with the provider before opening public sales.

Subscription checkout uses the existing Daraja app configuration, stored only in the backend environment:

```env
MPESA_ENV=sandbox
MPESA_CONSUMER_KEY=<Daraja app consumer key>
MPESA_CONSUMER_SECRET=<Daraja app consumer secret>
MPESA_SHORTCODE=<Safaricom-issued shortcode>
MPESA_PASSKEY=<Safaricom-issued STK passkey>
MPESA_CALLBACK_URL=https://api.example.org/api/mpesa/callback
```

Create a Daraja app in the Safaricom Daraja developer portal to obtain consumer credentials, then obtain the shortcode and STK passkey from the relevant Safaricom business/paybill setup. Register a publicly reachable HTTPS callback URL; for production, set `MPESA_ENV=production`. Never place these credentials in frontend variables, commit them, or paste them into support requests.

Public software-license checkout sends an STK prompt to the supplied Kenyan phone. The callback URL must be a publicly reachable HTTPS URL ending in `/api/mpesa/callback`; each checkout receives a one-time callback token that is stored hashed and appended automatically. A callback is accepted for automatic confirmation only when its token, amount, payer phone, and unique M-Pesa receipt match the pending request. A confirmed license payment is added to the finance ledger and moved to **Pending approval**, so the System Admin only needs to approve the workspace. A callback with mismatched details or a duplicate receipt is held for manual statement reconciliation instead.

Online M-Pesa checkout is shared by software licenses, donations, school fees, and individual course certificates. Keep all Daraja values in the backend secret manager only. If any consumer key, consumer secret, or passkey has been pasted into a chat, ticket, or source file, revoke it in Daraja and replace it before enabling live checkout. Use a stable, public HTTPS callback domain; temporary tunnel URLs can expire and prevent provider callbacks from reaching the backend. Do not validate live payments with real customers—use the Daraja sandbox and an eligible test phone first.

School-fee checkout uses the same configured Daraja callback and one-time-token validation. It does not report a payment as successful until the callback confirms the expected amount, phone number, and receipt; the student page polls the payment status and refreshes the fee ledger after confirmation. Missing Daraja credentials or an invalid public HTTPS callback return a configuration error instead of a simulated success.

The public **Donate** page uses the same STK flow. A matching successful callback records the M-Pesa receipt, credits the platform donation ledger, and shows the donor a confirmation and receipt. No M-Pesa PIN is collected by the site. Donation checkout is limited to 150,000 KES per request.

Approval creates the institution/organization administrator as inactive and emails a one-time password setup link that expires after 48 hours; passwords are never emailed. The administrator activates the account and then signs in through the existing OTP security flow. For an offline payment or a payment that needs callback reconciliation, a System Admin can still verify the provider statement manually before approving access.

The finance page can also record donations made outside the online Donate page after an administrator reconciles the receipt or cash record; references must be unique to prevent double-crediting. It reserves funds when a withdrawal is requested but does not send money to M-Pesa or a bank. Execute the payout through the provider, then record its external reference as paid; rejecting a request releases the reservation. Subscription payments, online and reconciled donations, and withdrawals are written to the platform ledger. These multi-record financial and provisioning operations require MongoDB transactions, so use a replica-set deployment such as MongoDB Atlas.

The System Admin finance ledger and purchase-request list are paginated so older records remain accessible; finance rows show each recorded M-Pesa receipt or external payment reference. Donation callbacks that do not match the requested payment are kept in a paginated reconciliation queue and are not credited until reviewed against the provider statement. After a verified purchase is approved, the administrator receives a one-time password-setup invitation naming the institution or organization. If delivery fails, correct the backend email configuration and use **Resend invite**; the system does not email passwords.

Authenticated public uploads are restricted to recognized image, document, text, and video formats; file extensions and MIME types must agree, and binary formats are signature-checked before public storage. HTML, SVG, and script-capable web files are not accepted or served from `/uploads`. Docker Compose mounts the existing `backend/uploads` directory into the backend container so uploads persist across container replacement.

## Independent online courses

Public registration creates an email-verified `individual` learner account without a school assignment. Individuals can enroll in published platform courses for free, then access private PDF/video lesson files, complete lesson progress, submit text assignments, and view their percentage completion. Platform courses and certificate designs are managed from **System Admin → Online Courses**. A course can be published after it has at least one published lesson; each course must have its certificate fee configured in KES.

Course lesson files are stored in `private-uploads/platform-courses` and referenced by a portable storage key. The repository's Docker Compose configuration mounts that directory outside the backend container so redeploying or recreating the container does not remove uploaded resources. On Render, add a persistent disk to the backend Web Service mounted at `/app/private-uploads` and set `COURSE_STORAGE_ROOT=/app/private-uploads/platform-courses`; then redeploy. Without a persistent mount, uploaded course files can disappear after a restart. If a deployment has already removed a file from ephemeral storage, its database record cannot restore the file: mount persistent storage first, then re-upload the affected lesson resource. PDFs use authenticated byte-range requests; image and video playback uses a short-lived, course-scoped media link so browsers can stream and seek without first downloading the entire file into frontend memory. These resources must remain in private storage and must not be exposed through public `/uploads` paths. Restart the backend after deploying route changes so the running service registers the current API endpoints.

### AI course draft builder

The System Admin course builder extracts source text from PDF, DOCX, PPTX, CSV, TXT/Markdown, PNG/JPEG/WebP, and common audio/video formats (MP4, WebM, MOV, MKV, AVI, MPEG, 3GP, MP3, WAV, M4A, AAC, OGG, and FLAC). CSV sources require a named, unique header row and at least one data row; quoted fields and escaped quotes are supported. CSV extraction is limited to 10 MB, 25,000 rows, 100 columns, and 5,000 characters per field, then follows the same 500-page and 500,000-character course limits. Video sources are transcribed from their audio track; video frames are not analyzed. Generated outlines and materials remain drafts until an administrator reviews and publishes them.

Default resource limits are 30 files per draft, 100 MB per file, 500 extracted pages/slides/segments, and 500,000 extracted characters. Text is split into bounded model requests; large chapters are summarized in bounded batches before lesson generation. PPTX sources are indexed by slide; long text and document sources use reviewable segments. ZIP-based Office documents are parsed with decompression limits, and audio/video is locally segmented with a server-side FFmpeg executable before transcription.

These settings can be lowered in the backend environment (the code retains the stated hard ceilings):

```env
AI_COURSE_MAX_FILES=30
AI_COURSE_MAX_FILE_BYTES=104857600
AI_COURSE_MAX_PAGES=500
AI_COURSE_MAX_TEXT_CHARACTERS=500000
AI_COURSE_AUDIO_MODEL=whisper-1
FFMPEG_PATH=/absolute/path/to/ffmpeg
```

The configured OpenAI-compatible provider must support the selected audio transcription model. `AI_COURSE_AUDIO_MODEL` defaults to `whisper-1`; change it when the provider uses a different transcription model. Course-generation chat requests omit non-default sampling parameters for compatibility with models that only accept their default temperature. The capabilities endpoint reports the active limits and accepted MIME types to the admin UI.

System Admins can set required/optional assignments, each assignment's maximum score, and the score required to pass. Required assignments count toward certificate eligibility only after they have been graded at or above that course-specific pass mark. Certificate checkout is available only after every published lesson is complete and every required assignment is passed. The M-Pesa callback validates its one-time token, receipt, phone, and amount before the certificate is issued and the platform revenue ledger is credited. Certificate codes are eight characters and their QR links open a public authenticity check. The certificate snapshots the learner, course, fee, template, and issue date; template changes affect certificates issued later, not prior certificates.

Course lessons and tasks can be organized by chapter order and subtopic. Learners can filter chapter materials by PDF, image, video, or task; later chapters unlock after all lessons and required passing tasks in the preceding chapter are complete. Assignment submissions are chunked and graded against the System Admin's marking criteria using the configured chat model. If the AI provider is unavailable, the response is invalid, or the task has no usable criteria, the submission is preserved in the System Admin review queue instead of receiving an invented grade. Configure `AI_API_KEY` (or `OPENAI_API_KEY` / `OPENROUTER_API_KEY`) and `AI_CHAT_MODEL` (or `AI_MODEL`) in the backend environment for automatic grading and the individual course assistant.

Learners earn course XP for completing lessons and receiving assignment grades. A streak day requires both a course visit and a completed lesson on the same Nairobi calendar day. Course standings refresh every 20 seconds and show each learner's position, weekly XP, streak, and the previous week's course champion. The course assistant is available to individual learners, answers from published notes and PDF text in unlocked chapters, and does not receive locked lesson content. The learner navigation also includes **Ask AI**, which uses only the signed-in learner's published enrollments, unlocked notes, progress, assignment results, and active certificates. When `AI_EMBEDDING_MODEL` is configured, it embeds lesson chunks and caches vectors in a bounded process-local LRU cache; PDF text is also cached by file size and modification time. Without embeddings it uses lexical ranking across the same authorized course materials.

Document verification now accepts eight-character codes. Existing issued documents were stored with hashes only, so their old code text cannot be recovered from MongoDB. To rotate all existing school-document codes, first take a database backup, pause document issuance, and run from `backend`:

```powershell
node scripts/rotateDocumentCodes.js --confirm .\document-code-rotation.csv
```

This command requires `MONGO_URI` and a stable `DOCUMENT_SIGNING_SECRET` (or `JWT_SECRET` fallback), updates document hashes and signatures in a MongoDB transaction, and writes replacement codes to the new CSV path with owner-only file permissions where supported. The rotation invalidates every old verification link; securely distribute the new codes and regenerate/reissue printed PDFs and QR codes. Do not commit the generated CSV. If a `.pending` output file remains after an interrupted run, inspect it and the database before retrying.

## Verified documents

Set a stable, private signing secret before issuing documents:

```env
DOCUMENT_SIGNING_SECRET=<random secret of at least 32 characters>
FRONTEND_URL=https://somesha-kakuma-7bgs.vercel.app
FRONTEND_URLS=https://somesha-kakuma-7bgs.vercel.app
```

`DOCUMENT_SIGNING_SECRET` is used to sign immutable document snapshots. The service falls back to `JWT_SECRET` if it is unset, but a dedicated stable secret avoids invalidating verification signatures when authentication keys rotate. Never expose either secret to the frontend or commit real values.

Report-card emails include a colored PDF attachment rendered from the school's active report-card template. Each issuance gets a verification reference in the form `SK-<school-tag>-<random-token>`: the school tag is derived with HMAC from the signing secret and school ID, and the token contains 128 random bits. The PDF includes this reference and a QR code that opens the read-only verification page. Existing `SK-<random-token>` references remain verifiable.

Email delivery uses the Brevo transactional email API over HTTPS for OTP, security, and report messages. The PDF and QR tests use generated sample data and a mocked API request; they do not send email or write to MongoDB.

## Platform feedback reports

Every authenticated dashboard has a persistent **Report a problem** action for crashes, failures, access or billing issues, content corrections, suggestions, and other complaints. Reports include the submitting account, current page, and browser user-agent details; do not include passwords, payment PINs, or other secrets in report text. The System Admin reviews and updates report status and internal notes from **Feedback reports**.

The authenticated API accepts `POST /api/platform-feedback` with `category`, `title`, `description`, and `impact` (`low`, `normal`, or `high`). Optional `pageUrl` and `userAgent` fields provide troubleshooting context. Submission is limited to five reports per 15 minutes per source IP. System Admins can list/filter reports with `GET /api/platform-feedback` and update their status/internal note with `PATCH /api/platform-feedback/:reportId`.
