# BriefReady

**BriefReady** is an AI-powered project-brief generation platform built for CodePulse Hackathon Round 2. It transforms raw, unstructured client requests (emails, Slack messages, meeting notes) into clean, editable, evidence-verified project briefs.

## The Problem BriefReady Solves

Freelancers and small development teams routinely lose time and scope clarity when translating informal client messages into project briefs:
- Vague wishes are accidentally treated as confirmed scope.
- Important decisions are silently assumed rather than flagged as missing.
- Conflicting client statements (such as two launch dates) slip through unnoticed.
- AI summaries invent requirements that the client never actually asked for.

BriefReady enforces a strict, inspectable pipeline so every **Confirmed** and **Unclear** requirement stays tied to its verbatim quotation, verified for both **source existence** and **semantic support**.

## Main Features

- **Atomic requirement extraction & classification**: Separates compound sentences into individual requirements labeled **Confirmed** or **Unclear**.
- **Two-stage evidence verification**:
  1. Deterministic quotation verification checks exact and normalized substring matches with character offsets in the original client request.
  2. Separate semantic-support verification combines an independent Gemini audit pass with deterministic hedging/overlap guardrails. Confirmed items lacking strong verified support are automatically **downgraded to Unclear** with a clear explanation.
- **Missing decisions without fabrication**: Lists relevant absent decisions (impact, category, rationale) without inventing quotes.
- **Contradiction flagging**: Preserves both conflicting verbatim statements side by side instead of silently resolving them.
- **Deliverables checklist**: Maps concrete deliverables to requirement IDs (`Included` vs `Conditional`) with interactive completion checkboxes.
- **Prioritised client questions**: Deduplicates near-identical questions and ranks them using a transparent decision-support heuristic (impact, uncertainty, blocking status, relation type).
- **Full editing, copy, and PDF export**: Edit titles, summaries, requirements, missing decisions, deliverables, and questions in place; move items between Confirmed and Unclear; copy individual sections or the full brief; download a formatted PDF reflecting the **latest edited state**.

## Technology Stack

- **Frontend**: Next.js (App Router), React 19, TypeScript (strict mode), Tailwind CSS v4, Lucide React
- **Backend**: Node.js, Next.js Route Handlers (`server-only` boundaries)
- **AI**: Google Gemini API via the official `@google/genai` SDK (default model: `gemini-helium`, configurable via `GEMINI_MODEL`)
- **Validation**: Zod
- **PDF Export**: `@react-pdf/renderer` (dynamic client-side import)
- **Testing**: Vitest (unit & component tests) and Playwright (end-to-end tests)
- **Database**: Not required for the core workflow (no unimplemented Supabase claims; placeholder env comments provided only for future persistence).

## Folder Structure

```text
briefready/
├── public/
│   ├── icons/                      # BriefReady SVG brand mark
│   └── images/                     # BriefReady wordmark asset
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── analyze/route.ts    # POST /api/analyze route handler
│   │   │   └── health/route.ts     # GET /api/health route handler
│   │   ├── globals.css             # Tailwind v4 theme & design tokens
│   │   ├── layout.tsx              # Root layout & typography (Inter)
│   │   └── page.tsx                # Thin server component shell
│   ├── components/
│   │   ├── layout/                 # AppHeader, AppFooter
│   │   ├── request/                # RequestForm, ExampleRequest
│   │   ├── results/                # AnalysisResults & section editors
│   │   ├── shared/                 # LoadingState, ErrorMessage, CopyButton
│   │   ├── ui/                     # Reusable Button & Badge primitives
│   │   └── BriefReadyWorkspace.tsx # Main stateful workspace
│   ├── features/
│   │   └── brief-analysis/
│   │       ├── hooks/              # useBriefAnalysis hook
│   │       ├── services/           # analysis-api fetch client
│   │       └── types/              # Domain types
│   ├── lib/
│   │   ├── constants/              # Limits, routes, examples, labels
│   │   ├── pdf/                    # BriefPdfDocument & download helper
│   │   ├── schemas/                # Zod schemas for request/AI/response
│   │   └── utils/                  # cn, id, copy formatters
│   ├── server/
│   │   ├── ai/                     # Gemini client & structured prompts
│   │   ├── analysis/               # Orchestrator & result normalization
│   │   ├── evidence/               # Quotation & semantic verification
│   │   ├── questions/              # Deduplication & priority heuristics
│   │   └── validation/             # Input & raw model JSON validators
│   └── types/                      # Shared API & domain re-exports
├── tests/
│   ├── unit/                       # Vitest unit, API & component tests
│   └── e2e/                        # Playwright end-to-end tests
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

## Setup & Installation

### Prerequisites

- Node.js 20+ (tested on Node 24)
- npm 10+
- A Google Gemini API key

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and set your Gemini API key:

```bash
cp .env.example .env.local
```

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-helium
GEMINI_TIMEOUT_MS=45000
```

> **Security**: `.env.local` is ignored by Git. Never expose `GEMINI_API_KEY` in client components or commit real secrets. All Gemini calls use `store: false` and execute strictly on the server inside `server-only` modules.

### 3. Run development server

```bash
npm run dev
```

Open `http://localhost:3000`.

## Available Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run typecheck` | Run TypeScript strict check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint |
| `npm test` | Run Vitest unit & component tests |
| `npm run test:e2e` | Run Playwright end-to-end tests |

## API Endpoints

### `GET /api/health`

Returns service health and whether `GEMINI_API_KEY` is configured (never exposes secret values).

```json
{
  "ok": true,
  "requestId": "hlth_a1b2c3d4",
  "data": {
    "status": "healthy",
    "service": "briefready",
    "timestamp": "2026-12-29T00:00:00.000Z",
    "geminiConfigured": true,
    "model": "gemini-helium"
  }
}
```

### `POST /api/analyze`

Analyses a raw client request and returns a validated, evidence-verified brief.

**Request body:**

```json
{
  "requestText": "Raw client request (20–15,000 characters)"
}
```

**Success response (`200`):**

```json
{
  "ok": true,
  "requestId": "req_a1b2c3d4",
  "data": {
    "id": "brief_...",
    "projectTitle": "...",
    "summary": "...",
    "originalRequest": "...",
    "confirmedRequirements": [],
    "unclearRequirements": [],
    "missingDecisions": [],
    "contradictions": [],
    "deliverables": [],
    "clientQuestions": [],
    "metadata": {
      "totalAtomicRequirements": 0,
      "downgradedCount": 0,
      "unverifiedQuoteCount": 0,
      "warnings": [],
      "semanticCheckMode": "gemini"
    }
  }
}
```

**Error response (`400`, `502`, `503`, `504`, `500`):**

```json
{
  "ok": false,
  "requestId": "req_a1b2c3d4",
  "error": {
    "code": "INVALID_INPUT",
    "message": "Please enter at least 20 characters describing the client request.",
    "details": [{ "field": "requestText", "message": "..." }]
  }
}
```

## Deployment (Vercel)

1. Push the repository to GitHub (`https://github.com/vijay8684/BriefReady`).
2. Import the repository in Vercel.
3. Add `GEMINI_API_KEY` (and optional `GEMINI_MODEL` / `GEMINI_TIMEOUT_MS`) under **Settings → Environment Variables**.
4. Deploy. No database provisioning is required for the core workflow.

## Notes on Evidence Verification & Heuristics

- **Zod** validates JSON structure and types only — it does **not** verify factual or semantic support.
- **Quotation verification** (`src/server/evidence/verify-quotation.ts`) confirms the quoted excerpt exists in the original request and computes exact character offsets.
- **Semantic-support verification** (`src/server/evidence/verify-semantic-support.ts`) separately judges whether the quotation entails the requirement statement, downgrading uncertain/hedged claims from Confirmed to Unclear.
- **Client question priority scores** (`src/server/questions/prioritize-questions.ts`) are transparent decision-support heuristics, not statistical guarantees.
