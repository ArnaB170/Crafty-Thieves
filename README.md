# CITYTRACE — The Truth Behind Every Street

An AI-assisted civic transparency prototype: a 3D district you can click, a permanent
record of what was reported and what was built, and an evidence-bound investigation
layer that reads the whole dataset and shows what does not reconcile.

**Every project, authority, budget, document and photograph in this application is
fictional demonstration data.** Nothing here represents a real government record.

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

Optional — enable live Gemini narration:

```bash
cp .env.example .env.local
# then set GEMINI_API_KEY
```

Without a key the product is fully functional: the AI layer falls back to the
deterministic rules engine, and the UI labels which engine produced each answer.

### Gemini models and the backup model

All AI calls go through `src/lib/gemini.ts`. If the main model is busy (HTTP 503/429, "high demand"),
CityTrace retries up to twice (about 1 s, then 2 s), then asks a backup model with the same API key,
and only then falls back to the rules engine. Bad requests and bad keys are not retried. The model
that actually answered, the number of attempts and whether the backup was used are shown in the
AI transparency log.

| Variable | Default | Notes |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Main model |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.8-flash` | Backup model; `none` disables it |

### Persistence (required for any hosted deployment)

Citizen reports, status changes, evidence, watchlists and notifications are kept
in Supabase (Postgres + Storage), so they survive serverless cold starts and are
shared by every user. Without Supabase credentials the app falls back to local
temp files — fine for `npm run dev` or an offline laptop demo, but data is lost
on Vercel.

1. Create a Supabase project (free tier) and run [`supabase/setup.sql`](supabase/setup.sql)
   in its SQL Editor. It creates the `app_state` table and the `issue-photos` bucket.
2. In `.env.local` (and in Vercel → Environment Variables), set:
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — Settings → API. Server-only; never commit.
   - `CITYTRACE_AUTH_SECRET` — signs session cookies (`openssl rand -base64 32`).
     **Required on Vercel**: sign-in refuses to run there without it.

Photos are resized in the browser (max 1600 px JPEG), which also strips GPS
location and other metadata, then validated by file signature on the server
and stored under random file names.

---

## The demo journey

1. **Overview** — district health, spending split by evidence strength, recurring
   failure sites, live civic trend.
2. **City Explorer** — click the red beacon on Begum Rokeya Sarani Link Road.
3. **Issue file** — the road has been reported **3 separate times** since 2023; the
   latest is reopened. Its permanent history is intact.
4. **Related project** — jump to `CT-DH-R01`: 96.9% of allocation reported spent,
   35% built, four of four milestones missed.
5. **Investigate** — run the deep-dive report: recurrence, schedule slip, spending
   reconciliation, missing information, and citations that link back to records.
6. **Ask** — "Why has the link road been repaired three times?" and follow the cited
   sources.
7. **Report an issue** — file your own; it appears in the register, on the 3D map,
   and in global search immediately.

Reset the demo at any time:

```bash
npm run reset:demo
```

---

## Responsible AI

The AI Investigation page shows, for every report, how it was produced and checked:

- **Deterministic scores.** The risk level and confidence score are computed by fixed rules
  from the stored record (`src/lib/analysis.ts`). Gemini is never asked for them; the panel
  lists every rule and its points.
- **Hallucination guard.** Every record id Gemini cites is checked against the record it was
  shown. Invented ids are removed and the rate is logged.
- **Privacy.** Photos are re-encoded in the browser (GPS and other metadata removed) and stored
  under random file names. Account names, emails and passwords never reach the model: names in
  records are replaced with roles before any prompt (`src/lib/ai-privacy.ts`).
- **Document Audit.** Gemini only transcribes an uploaded invoice or bill of quantities; every
  discrepancy (line items vs. total, quantity × rate, budget headroom, dates, project match) is
  computed by fixed rules in `src/lib/document-audit.ts`. Documents are never stored. Try the
  fictional sample at `public/samples/citytrace-sample-invoice.pdf` — it works offline too.
- **Bangla (বাংলা).** The report form has an English / বাংলা toggle. Reports written in Bangla are
  translated to English by Gemini for the internal record, with personal names replaced, while the
  Bangla original (names removed where the model could do so reliably) is what the public sees.
  Gemini's suggested category and severity are stored for a reviewer and never applied
  automatically; translation never blocks filing. Phone numbers and emails are removed from every
  report. Ask answers in the language of the question; offline, Bangla questions are mapped onto
  the rules engine's keywords (`src/lib/bangla.ts`).
- **Photo pre-assessment.** When a citizen attaches a photo, Gemini suggests the defect, a
  title (English and Bangla), a category and a 1–5 severity estimate with its own confidence
  (`src/lib/photo-triage.ts`). The form fills only empty or untouched fields, only at ≥ 60 %
  confidence, labels them "AI Pre-Assessment" and offers Undo. The severity estimate is shown,
  never stored as official severity. The photo is not stored or logged by this step.
- **Duplicate check (no AI).** While the report is written, open issues of the same category
  within 500 m (or at the same recognised street) are offered as "confirm this one instead"
  (`findPossibleDuplicates` in `src/lib/issue-store.ts`, `GET /api/issues/nearby`).
- **Comparative reasoning.** On the side-by-side comparison, which project performed better is
  decided by fixed rules (risk score, then days overdue, then verified progress —
  `src/lib/comparison.ts`). Gemini writes three explanation bullets from both records; cited ids
  are checked, and if the model is off, busy or fails the checks the rules engine writes the
  three bullets from the measures where the projects differ most.
- **Transparency log.** Every AI request is recorded — engine, model, outcome, latency, token
  counts, citation check — and shown in the panel (`GET /api/ai-log`). Questions, answers and
  identities are never logged.

## Modules

| Route | What it does |
| --- | --- |
| `/` | Transparency dashboard: KPIs, trend, category and sector comparison, money split, evidence coverage, AI insights |
| `/city-explorer` | Interactive 3D sector with marker filters, sector framing and evidence previews |
| `/civic-issues` | Permanent issue register with status/category/sector filters |
| `/civic-issues/[id]` | Full issue file: history, evidence, related project, prior reports at the location, status management |
| `/civic-issues/report` | Citizen reporting (English / বাংলা) with photo attachment, AI photo pre-assessment and a nearby-duplicate check |
| `/public-projects` | Project explorer with search and status/sector filters |
| `/public-projects/[id]` | Project ledger: budget position, milestone schedule, evidence, linked issues |
| `/money-tracker` | Allocated / reported / verified spend with interactive charts |
| `/ai-investigation` | City-wide anomaly sweep, civic Q&A, deep-dive investigations |

## API

| Route | Purpose |
| --- | --- |
| `POST /api/issues` | File a citizen report |
| `PATCH /api/issues/[id]` | Change status (appends to permanent history) |
| `POST /api/ask` | Answer a civic question from the dataset |
| `POST /api/investigate` | Generate an evidence-bound investigation report |
| `POST /api/ingest-document` | Read an invoice / BOQ / inspection report (PDF or photo) and reconcile it against the project ledger |
| `POST /api/triage-photo` | AI pre-assessment of a report photo (suggestions only; photo not stored) |
| `GET /api/issues/nearby` | Open issues of the same category within ~500 m of a report being written (no AI) |
| `POST /api/compare` | Why one project performed better than another: rule-based verdict + 3 grounded bullets |
| `GET /api/ai-log` | Public AI transparency log (no questions, answers or identities) |

---

## Architecture

```
src/
├─ app/
│  ├─ (app)/              # all shell-wrapped routes
│  └─ api/                # report, status, ask, investigate
├─ components/
│  ├─ layout/             # sidebar, top bar, search, notifications
│  ├─ ui/                 # Panel, Badge, StatCard, PageHeader, skeletons
│  ├─ city/               # R3F scene + explorer
│  ├─ ai/                 # ask, findings, workbench
│  ├─ money/ dashboard/   # Recharts modules
│  └─ evidence/           # evidence tiles
├─ data/                  # seeded sectors, projects, issues, evidence
├─ lib/                   # stats, ask, anomalies, dashboard, issue store
├─ types/                 # domain model
└─ utils/                 # formatting, tones
```

**Data model** — `Sector ──< Issue >── Project ──< Milestone`, with `Evidence`
attached to issues and projects. Recurrence is derived from a shared `locationKey`,
so "the same problem came back" is a data relationship, not a text match.

**Two rules the code enforces:**

- *Money is never merged.* Allocated, reported and independently verified spend are
  separate fields, and "missing" is displayed as missing.
- *Statistics are never typed in.* Every figure is computed from the dataset; the
  dashboard, register and map share one source of truth.

**Citizen reports** are persisted by a small server-side store
(`src/lib/issue-store.ts`) layered over the immutable seed data, so submitted
reports survive reloads and flow into every module.

---

## Commands

```bash
npm run dev         # development server
npm run build       # production build
npm run start       # serve the production build
npm run lint        # ESLint (Next 16 removed `next lint`)
npm run typecheck   # tsc --noEmit
npm test            # Vitest unit tests (src/__tests__): stats, anomalies, analysis, geo, timeline
npm run check:links # crawl the running app for broken internal links
npm run reset:demo  # clear reports, status changes, notifications and photos
                    # (local temp files + Supabase from .env.local)
npm run reset:demo -- --env=.env.prod --yes   # reset another environment, e.g. production
```
