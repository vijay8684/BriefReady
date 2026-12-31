export const REQUEST_LIMITS = {
  MIN_LENGTH: 20,
  MAX_LENGTH: 15000,
  RECOMMENDED_MIN: 80,
  /** Raw HTTP JSON body cap (bytes) enforced before full JSON parsing. */
  MAX_BODY_BYTES: 65536,
} as const;

export const RATE_LIMIT_DEFAULTS = {
  MAX_REQUESTS: 5,
  WINDOW_SECONDS: 60,
} as const;

export const API_ROUTES = {
  ANALYZE: "/api/analyze",
  HEALTH: "/api/health",
} as const;

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GEMINI_AUDIT_MODEL = "gemini-3.5-flash-lite";
export const ROUTE_MAX_DURATION_MS = 60000;
/** Leaves ~8s headroom inside the 60s route limit for parsing, normalization, and response. */
export const DEFAULT_ROUTE_BUDGET_MS = 52000;
export const DEFAULT_PRIMARY_TIMEOUT_MS = 34000;
export const DEFAULT_AUDIT_TIMEOUT_MS = 14000;
export const MIN_AUDIT_BUDGET_MS = 3500;
export const DEFAULT_GEMINI_TIMEOUT_MS = DEFAULT_PRIMARY_TIMEOUT_MS;

export const CLASSIFICATION_META = {
  confirmed: {
    label: "Confirmed",
    description: "Explicitly stated and sufficiently specific in the client request.",
    badgeClass: "bg-confirmed-bg text-confirmed-text border-confirmed-border",
    dotClass: "bg-confirmed",
  },
  unclear: {
    label: "Unclear",
    description: "Mentioned in the request, but missing important detail or certainty.",
    badgeClass: "bg-unclear-bg text-unclear-text border-unclear-border",
    dotClass: "bg-unclear",
  },
  missing: {
    label: "Missing",
    description: "A relevant project decision not specified by the client.",
    badgeClass: "bg-missing-bg text-missing-text border-missing-border",
    dotClass: "bg-missing",
  },
} as const;

export const PRIORITY_META = {
  high: {
    label: "High priority",
    badgeClass: "bg-missing-bg text-missing-text border-missing-border",
  },
  medium: {
    label: "Medium priority",
    badgeClass: "bg-unclear-bg text-unclear-text border-unclear-border",
  },
  low: {
    label: "Low priority",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
} as const;

export const EXAMPLE_REQUESTS = [
  {
    id: "dental-clinic",
    label: "Dental clinic booking site",
    summary: "Contains clear scope, vague features, missing decisions, and a timeline contradiction.",
    text: `Hi team, we need a new website for BrightSmile Dental Clinic to replace our outdated brochure site.

We need five main pages: Home, Services, Our Dentists, Patient Resources, and Contact. Patients must be able to book an appointment online and receive an automated confirmation email. The site should match our existing teal and white brand colors and work cleanly on mobile phones.

We also want some kind of patient portal where returning patients can see stuff like past visits and maybe pay bills later. The homepage should feel modern and trustworthy, and our receptionist needs an easy way to update clinic hours and holiday notices without calling a developer.

We are planning to launch by June 15 before our summer campaign. Actually, we probably don't need it live until early July once our new dentist joins, so let's keep the schedule flexible. Also, we have a modest budget and want a quick turnaround.`,
  },
  {
    id: "b2b-saas-onboarding",
    label: "B2B SaaS analytics MVP",
    summary: "Product brief with explicit integrations alongside open security and billing decisions.",
    text: `We are building a lightweight customer-retention dashboard called ChurnLens for mid-market SaaS teams.

MVP must support Google SSO login, CSV upload for historical customer records, and a daily sync with HubSpot CRM. Account managers need a table view sorted by renewal date, basic filtering by plan tier, and the ability to export filtered views as CSV. All dates should be displayed in UTC and the interface should be desktop-first.

We'd like smart alerts when an account looks risky, plus some executive summary reports sent automatically every week. Data should stay secure and comply with enterprise standards. No design files exist yet, and we want a clickable prototype first before locking down the engineering phase.`,
  },
] as const;
