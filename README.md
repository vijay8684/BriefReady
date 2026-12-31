# BriefReady

**BriefReady** is an AI-powered project-brief generation platform built for CodePulse Hackathon Round 2. It transforms raw, unstructured client requests into clean, editable, evidence-verified project briefs — complete with shareable client clarification links and preliminary PERT time/cost estimation.

## Main Features

- **Evidence-Verified Scope Analysis**: Atomic requirement extraction (`Confirmed` vs `Unclear`), verbatim quotation verification with exact character offsets, independent Gemini semantic-support auditing (`gemini-3.5-flash-lite` default), negation/hedging guardrails, contradiction preservation, and quote-free missing decisions.
- **Edit Integrity & Manual Decisions**: Editing only a title/category preserves verification; editing a requirement statement marks `Edited — evidence review required`, keeps the original AI statement and quote for history, and moves Confirmed items into Unclear. Direct promotion of Unclear → Confirmed is blocked; manual acceptance is tracked separately.
- **Shareable Client Clarification Workflow**:
  - Generate cryptographically secure, unguessable `/review/[token]` links (no client login required, 7-day default expiry, revocable).
  - Separate private owner token (stored in `sessionStorage`, sent via header only; never placed in public URLs).
  - Only SHA-256 hashes of both tokens are stored in Supabase PostgreSQL.
  - Immutable, append-only clarification history (`brief_share_events`) with `Correct` / `Needs correction` feedback, partial answers, optional notes, and 5-second active-tab polling.
  - Client responses never silently overwrite freelancer edits or verified classifications.
- **Preliminary Project Estimate (PERT)**:
  - Generates an editable WBS strictly from evidence-verified Confirmed requirements via `POST /api/estimate`.
  - Computes deterministic PERT hours: `E = (O + 4M + P) / 6`, validating `O > 0`, `M >= O`, `P >= M`.
  - Editable hourly rate (defaults to blank — never invented), currency selector (`INR ₹` default, `USD $`, `EUR €`, `GBP £`), contingency %, and separate external expenses.
  - Flags the estimate for review if any linked Confirmed requirement is edited, downgraded, or deleted.
- **Copy & PDF Export**: Copies and exports the latest edited brief, clarification responses (clearly marked separate from verified scope), and preliminary PERT estimate as a formatted PDF.

## Environment Variables

Copy `.env.example` to `.env.local` for local runs (and configure the same values in **Vercel → Settings → Environment Variables** for production). Never commit `.env.local` or real secrets.

```env
# Required: Google Gemini API key (server-side only)
GEMINI_API_KEY=your_gemini_api_key_here

# Required in production (Vercel): Upstash Redis shared IP-based rate limiting
UPSTASH_REDIS_REST_URL=https://your-redis-instance.upstash.io
UPSTASH_REDIS_REST_TOKEN=your_upstash_redis_rest_token_here

# Required for Shareable Client Review Links (Supabase PostgreSQL, server-side only)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here

# Optional model & timeout tuning
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_AUDIT_MODEL=gemini-3.5-flash-lite
# ANALYZE_RATE_LIMIT_MAX=5
# ANALYZE_RATE_LIMIT_WINDOW_SECONDS=60
```

## Supabase Database Setup (Share Links & Answer History)

1. Create a project in [Supabase](https://supabase.com/).
2. Open **SQL Editor** and run the migration file:
   [`supabase/migrations/20261231000000_create_brief_shares.sql`](supabase/migrations/20261231000000_create_brief_shares.sql)
   This creates:
   - `public.brief_shares` (hashed public & owner tokens, client-safe snapshot, expiry, revocation)
   - `public.brief_share_events` (strictly append-only immutable history protected by a DB trigger)
   - Row Level Security enabled on both tables with **no** `anon` / `authenticated` policies (all access goes exclusively through server-side routes using `SUPABASE_SERVICE_ROLE_KEY`).
3. Copy your Project URL and Service Role Key into `.env.local` and Vercel Environment Variables.
4. Confirm `GET /api/health` returns `"supabaseConfigured": true`.

> **Without Supabase credentials:** Creating share links returns HTTP `503 DATABASE_NOT_CONFIGURED` — BriefReady never fabricates fake share links.

## API Endpoints

| Endpoint | Method | Auth / Protection | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Health + boolean config status (`geminiConfigured`, `rateLimitConfigured`, `supabaseConfigured`) |
| `/api/analyze` | `POST` | Upstash IP rate limit (5/min), 64 KB body cap | Extract, verify, classify brief & generate questions |
| `/api/estimate` | `POST` | Upstash IP rate limit (6/min), 128 KB body cap | Generate PERT WBS strictly from verified Confirmed requirements |
| `/api/shares` | `POST` | Upstash IP rate limit (10/min), 256 KB body cap | Create persistent 7-day client review link (returns public URL + one-time owner token) |
| `/api/shares/[id]` | `GET` / `POST` / `DELETE` | Owner token header (`x-briefready-owner-token`) | Poll status & history / mark response reviewed / revoke link |
| `/api/review/[token]` | `GET` | Public high-entropy token | Fetch client-safe brief snapshot & prior submissions (no login) |
| `/api/review/[token]/responses` | `POST` | Upstash IP rate limit (10/min), 64 KB body cap | Append immutable client clarification response (partial answers allowed) |

## Commands

```bash
npm install
npm run dev          # Local dev server (http://localhost:3000)
npm run typecheck    # TypeScript strict check
npm run lint         # ESLint
npm test             # Vitest unit & component tests
npm run build        # Production build
npm run test:e2e     # Playwright end-to-end tests
```
