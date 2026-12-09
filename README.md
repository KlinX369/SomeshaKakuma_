# SomeshaKakuma

SomeshaKakuma is a web-based learning and school-management platform for Kenyan schools, organizations, independent learners, and the platform operations team. This README is the product-level MVP guide: update it whenever a released feature, workflow, or required integration changes. Backend-specific setup and operational details are in [backend/README.md](./backend/README.md).

## ✨ MVP at a glance

| Icon | Capability | What it does |
| --- | --- | --- |
| 🏫 | School and organization workspaces | Separate school/organization tenants, staff, learners, classes, subjects, settings, and reports. |
| 👥 | Role-based access | Supports System Admin, organization admin, school admin, instructor, student, and independent learner experiences. |
| 📚 | Teaching and learning | Manage courses/classes, subject materials, attendance, announcements, and student learning resources. |
| 📝 | Assignments and assessment | Instructors create class assignments; learners submit answers/files; supported question types can be automatically marked, with submissions and grades available to teaching staff. |
| 🎓 | Independent online courses | Public course catalog, enrollment, private lessons, chapter progress, text tasks, AI marking, manual review, XP/leaderboards, and paid certificates. |
| 📖 | Library | Catalog and loan records, reservations, librarian workflows, and student request tracking. |
| 💬 | Communication | In-app notifications, messaging/discussion features, email notices, and optional SMS delivery. |
| 💳 | School and platform finance | School fees and payment records; platform plans, tenant licenses, donations, and finance reconciliation. |
| 📄 | Documents | Report cards, document/certificate verification, and course certificate issuance. |
| 🤖 | Learning assistance | AI-generated video transcripts, PDF/text study summaries and flashcards, school-material vector search, course-scoped chat, and AI readiness checks. |
| 🛡️ | Account security | Authentication, role authorization, email verification/OTP for staff, trusted devices, and rate-limited sensitive flows. |
| 🐛 | Feedback | Authenticated users report problems; System Admins review and track reports. |

## 👤 Main user journeys

### 🏫 School and organization users

1. A System Admin provisions a school or organization and manages its tenant/license.
2. Administrators manage users, workspace settings, classes, subjects, academic activities, communications, fees, and reports.
3. Instructors prepare course materials and assignments, review learner work, record grades, and communicate with their classes.
4. Students access their assigned learning, course materials, attendance/announcements, library requests, fees, and assessment feedback.
5. Librarians manage the catalog and loans; approved reservations issue an available copy and create a loan record.

### 🎓 Independent online learners

1. Register and verify an individual learner account, then browse and enroll in published courses.
2. Study published PDF, image, video, text, or HTTPS-link lessons directly in the course page; answer completion checks and track progress by chapter.
3. Complete published text assignments. The configured AI marker grades against the administrator's criteria; if the grader/provider/criteria is unavailable, the answer is preserved for System Admin review instead of receiving an invented grade.
4. View feedback and scores, retry work that has not passed, and see course XP/leaderboard progress.
5. Use **Ask AI** in the learner navigation for help with personal course progress, assignment status and feedback, certificates, and unlocked course notes.
6. Update your name, bio, contact details, and password in **Settings**.
7. Complete every lesson and pass all required assignments, then pay the configured certificate fee through M-Pesa and receive a verifiable certificate after the payment callback is confirmed.

### 🧑‍💼 System Admin online-course workflow

1. Open **System Admin → Online Courses** and create a draft course with its certificate fee.
2. Add course lessons, private course files/text/link content, completion checks, chapter/subtopic order, and assignments.
3. Configure each assignment's instructions, marking criteria, maximum score, pass mark, certificate requirement, and learner-visible publish state. Draft assignments remain hidden from learners.
4. Review the **Assignment grading** queue. Filter by status and course or search by learner, assignment, or answer; inspect the full answer and save a manual score and feedback.
5. Update course publication and maintain the certificate design. Published courses need a published lesson. Learner certificate eligibility is recalculated from lesson completion and required-task passing.

Learner course answers are text submissions (up to 20,000 characters). Manual grading can override an automatic grade. If an assignment's maximum score is reduced, the server rejects the change if it would make an existing learner grade exceed the new maximum. A change to the pass mark changes the pass/fail decision for existing scores.

## 🧩 Online-course feature status and dependencies

- ✅ Administrators can create/edit courses, add/edit/delete lessons and assignments, publish/unpublish courses and assignments, define marking criteria and score thresholds, grade submissions, and edit certificate design.
- ✅ Learners can enroll, access published course content, complete lesson checks, submit tasks, view grades/feedback, and pay for certificates after qualifying.
- ✅ Instructors can upload PDF, image, and video materials or type/paste a text document online; supported files and text are previewed in-page without downloading.
- ✅ Indexed course materials can provide video transcripts, summaries, flashcards, and source-cited Q&A. AutoLessons requires a configured chat model; material indexing additionally requires an embedding model and the Atlas Vector Search index.
- ✅ Individual-course chat uses only published lessons from unlocked chapters. When an embedding model is configured it uses cached semantic chunk retrieval; otherwise it ranks the permitted lesson text lexically.
- ✅ Long submissions are split into grading chunks; the grade is checked against the configured maximum. Provider failures or missing criteria create a manual-review item.
- ⚙️ Automated marking, AutoLessons, and chat require a configured provider key and chat model. Instructors can check readiness under **Course Materials → AI status**; `GET /api/ai/status` reports configuration only and never returns credentials.
- ⚙️ School-material Q&A/semantic search requires a compatible embedding model and Atlas Vector Search index.
- ⚙️ Email, SMS, social sign-in, and live Daraja payments require provider configuration. Without required live payment credentials, checkout must not be treated as a successful payment.
- ⚙️ Platform finance records/reconciles payments and withdrawals; recording a withdrawal does not itself send money to a bank or mobile wallet.

## 🛠️ Run locally

### Docker Compose

1. Configure the backend environment in `backend/.env` (see [Environment variables and provider credentials](#-environment-variables-and-provider-credentials)). Use one `NAME=value` assignment per line; Docker Compose rejects standalone text or multiline values in this file.
2. From the repository root, run:

   ```powershell
   docker compose up --build
   ```

3. Open <http://localhost:5173>. The API listens at <http://localhost:5000>.

Docker Compose runs both services in local-development mode. The browser uses
`http://localhost:5000` for API requests and the backend uses
`http://localhost:5173` for frontend redirects, even if `backend/.env` contains
deployment URLs.

### Run the applications separately

```powershell
cd backend
npm install
npm run dev
```

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend dev server and backend dev script use local origins; the browser
URL is `http://localhost:5173`. A generic `VITE_BACKEND_URL` in the frontend
environment is ignored on local hosts, and the backend's `npm run dev` forces
development mode so `FRONTEND_URL`, `FRONTEND_URLS`, and `BACKEND_URL` from
`backend/.env` cannot redirect local flows to a deployed site. The backend
still requires `MONGO_URI` and a `JWT_SECRET` of at least 32 characters at
startup. Use a MongoDB replica set (such as Atlas) for workflows that rely on
transactions.

### Checks

```powershell
cd backend
npm test
```

```powershell
cd frontend
npm run lint
npm run build
```

## 🔐 Environment variables and provider credentials

Keep backend secrets in `backend/.env` for local development and in the backend host's secret manager in production. Do not copy backend credentials into `frontend/.env`, commit `.env` files, or paste secret values into tickets or chat. Rotate any credential that has been exposed. The checked-in `.env` ignore rules exclude local environment files.

### Required runtime configuration

| Variable | Purpose | Where/how to obtain or set it |
| --- | --- | --- |
| `MONGO_URI` | MongoDB connection used by the backend. | MongoDB Atlas: create a database user in **Security → Database Access**, allow only the backend's required network locations, then copy the application's cluster connection string. Replace its database user/password securely. Use a replica-set deployment for transactions. |
| `JWT_SECRET` | Signs authentication tokens; must be at least 32 characters. | Generate a unique random value using a password manager or cryptographically secure generator. It is not a third-party API key. |
| `PORT` | Backend listen port; defaults to `5000`. | Set to the port provided by the hosting platform, or omit locally. |
| `NODE_ENV` | Runtime mode; defaults to development. | Set to `production` on the production backend. Production requires HTTPS frontend/backend URLs. |
| `FRONTEND_URL` | Primary frontend origin for redirects, email links, and CORS. | Set to the deployed frontend origin in production. Local development always uses `http://localhost:5173`, ignoring this value. |
| `FRONTEND_URLS` | Comma-separated CORS allowlist for additional frontend origins. | Set exact deployed frontend origins in production. Local development only allows `http://localhost:5173` and `http://127.0.0.1:5173`. |
| `BACKEND_URL` | Public backend origin used when generating links and callbacks. | Set to the backend's public origin in production. Local development always uses `http://localhost:5000`, ignoring this value. |
| `ADMIN_BOOTSTRAP_EMAIL` | Email address eligible for the initial System Admin bootstrap flow. | Set to the intended administrator's email. No external credential is issued for this value. |
| `VITE_BACKEND_URL` | Frontend's API origin, embedded into production Vite builds. | Set to the deployed API origin in Vercel and rebuild after changing it. Local development and local-host previews always use `http://localhost:5000`, regardless of this value. |

### External API and service variables

| Variables | Provider and credential setup |
| --- | --- |
| `AI_API_KEY` (or `OPENAI_API_KEY` / `OPENROUTER_API_KEY`), `AI_BASE_URL`, `AI_CHAT_MODEL` (or `AI_MODEL`), `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_DIMENSIONS`, `AI_TRANSCRIPTION_MODEL` | Used for course AI tools, task auto-marking, and supported study workflows. Create a server-side key in [OpenAI Platform](https://platform.openai.com/api-keys) or [OpenRouter](https://openrouter.ai/settings/keys). Choose models available to that key. OpenAI uses its standard API endpoint by default; OpenRouter uses its OpenAI-compatible endpoint unless `AI_BASE_URL` is set. `AI_EMBEDDING_MODEL` and matching `AI_EMBEDDING_DIMENSIONS` are needed for semantic indexing/retrieval, not AutoLessons alone. Never expose the key in Vite variables. |
| `ATLAS_VECTOR_INDEX_NAME` | Name of the Atlas Vector Search index used for course-material retrieval. | In MongoDB Atlas, create a Vector Search index on the `materialchunks` collection. Match the index name and vector dimensions to `ATLAS_VECTOR_INDEX_NAME` and `AI_EMBEDDING_DIMENSIONS`; see the index definition in [backend/README.md](./backend/README.md). |
| `MPESA_ENV`, `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_URL` | Safaricom Daraja STK checkout for platform, school-fee, donation, and course-certificate payments. | Create/use a Daraja app at the [Safaricom Daraja portal](https://developer.safaricom.co.ke/) to obtain the app consumer key/secret. Obtain the shortcode and STK passkey from the relevant Safaricom business/paybill setup. Set `MPESA_CALLBACK_URL` to a public HTTPS URL ending `/api/mpesa/callback`. Use `MPESA_ENV=sandbox` for test transactions; live payments require Safaricom production enablement and production credentials. |
| `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `MAILJET_SENDER_EMAIL`, `SUPPORT_EMAIL` | Mailjet API (primary) for OTP, invitations, notices, and reports. Gmail SMTP remains a fallback when configured with `EMAIL_USER` and `EMAIL_APP_PASSWORD`; `SUPPORT_EMAIL` is an optional reply-to address. | Create Mailjet API credentials and verify the sender address configured as `MAILJET_SENDER_EMAIL`. Store all credentials in the backend deployment environment. For SMTP fallback, set `EMAIL_USER` and an app password in `EMAIL_APP_PASSWORD`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth sign-in. | In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), configure the OAuth consent screen and create an OAuth client. Add the backend callback URI `https://<backend-host>/auth/google/callback` to authorized redirect URIs. Set the issued client ID and secret on the backend only. |
| `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID` | Optional Africa's Talking SMS sending. `AT_SENDER_ID` may be omitted unless an approved sender ID is available. | Create an account/application in [Africa's Talking](https://account.africastalking.com/), select the correct sandbox or live environment, and copy the username/API key. Register/obtain a sender ID if required by the account and destination country. |
| `DOCUMENT_SIGNING_SECRET` | Signs document and course-certificate verification snapshots. | Generate a stable, private random secret of at least 32 characters; no provider issues it. The application falls back to `JWT_SECRET`, but a dedicated key avoids coupling signatures to authentication-key rotation. |

### Names present in the local backend `.env` but not currently consumed

The local `backend/.env` also contains these names, but current backend source does not read them; configuring them does not enable these integrations:

`FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_CALLBACK_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REDIRECT_URI`, `MONGOBD_PASSWORD`, `MONGODB_CONNECTION_STRING`, `MONGODB_USERNAME`, `SESSION_SECRET`.

The supported OAuth provider currently wired in the backend is Google. The backend uses `MONGO_URI` (not the three alternate MongoDB names above). Remove obsolete local entries when convenient, but do not delete or alter another developer's environment file as part of routine feature work.

### Production readiness checklist

- 🔒 HTTPS for frontend and API; set exact `FRONTEND_URL`, `FRONTEND_URLS`, and `BACKEND_URL`.
- 🔑 Store backend credentials in the deployment secret manager; keep provider keys out of frontend builds and logs.
- 🗄️ Restrict MongoDB network access and use a replica set for transaction-backed flows.
- 🧪 Test Daraja callbacks, AI readiness and provider connectivity, OTP email, and account invitations in sandbox/staging before production use.
- 💸 Verify payment receipts against provider statements before any manual reconciliation or offline payment approval.

## 📌 Documentation maintenance

When a feature, role workflow, payment path, API integration, or environment-variable contract changes, update the relevant MVP section here and the detailed setup notes in [backend/README.md](./backend/README.md) in the same change.
