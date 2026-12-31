import type {
  RequirementItem,
  RequirementKind,
} from "@/features/brief-analysis/types/analysis";

const CONSTRAINT_PATTERNS = [
  /\b\d+\s*(?:hour|hr|day|week|month)s?\b/i,
  /\bdeadline\b|\btimeline\b|\blaunch date\b|\bdue date\b|\bturnaround\b/i,
  /\bbudget\b|\bcost limit\b|\bunder\s*[$₹€£]/i,
  /\bmvp\b|\bphase\s*(?:1|one|2|two)\b/i,
];

const TECHNOLOGY_PATTERNS = [
  /\b(python|javascript|typescript|java|c#|go|rust|php|ruby|swift|kotlin)\b/i,
  /\b(react|next\.?js|vue|angular|svelte|streamlit|flask|fastapi|django|node\.?js|express|rails|laravel|supabase|firebase|postgres(?:ql)?|mysql|mongodb|redis|openai|anthropic|claude|gemini|tailwind|bootstrap)\b/i,
  /\btechnology stack\b|\btech stack\b|\bprogramming language\b|\bframework\b|\bhosting\b|\baws\b|\bvercel\b/i,
];

const DESIGN_PATTERNS = [
  /\b(color|colour|theme|brand|font|typography|logo|dark mode|light mode|minimalist|modern|aesthetic|teal|blue|red|green|white)\b/i,
];

const NON_FUNCTIONAL_PATTERNS = [
  /\b(performance|security|accessibility|wcag|gdpr|hipaa|scalab|uptime|latency|seo|responsive|mobile[- ]friendly|fast load|encrypted|encryption)\b/i,
];

const DELIVERABLE_PATTERNS = [
  /\b(deliverable|prototype|wireframe|documentation|handover|source code|figma|design file|deck|report)\b/i,
];

/**
 * Infers a requirement's kind cleanly when not explicitly supplied by an older
 * analysis snapshot or model output.
 */
export function inferRequirementKind(
  item: Pick<RequirementItem, "kind" | "title" | "statement" | "category">
): RequirementKind {
  if (item.kind) return item.kind;

  const cat = item.category.toLowerCase();
  const text = `${item.title} ${item.statement}`.toLowerCase();

  if (
    cat.includes("timeline") ||
    cat.includes("deadline") ||
    cat.includes("budget") ||
    cat.includes("constraint") ||
    cat.includes("schedule")
  ) {
    return "constraint";
  }
  if (cat.includes("tech") || cat.includes("stack") || cat.includes("language")) {
    return "technology";
  }
  if (cat.includes("design") || cat.includes("brand") || cat.includes("theme") || cat.includes("ui/ux")) {
    return "design";
  }
  if (cat.includes("security") || cat.includes("performance") || cat.includes("accessib") || cat.includes("non-func")) {
    return "non_functional";
  }

  if (CONSTRAINT_PATTERNS.some((p) => p.test(text))) return "constraint";
  if (
    TECHNOLOGY_PATTERNS.some((p) => p.test(text)) &&
    /\b(use|using|built with|stack|language|framework|in python|in react|in node)\b/i.test(text)
  ) {
    return "technology";
  }
  if (DESIGN_PATTERNS.some((p) => p.test(text)) && !/\bpage\b|\bbutton\b|\bform\b/i.test(text)) {
    return "design";
  }
  if (NON_FUNCTIONAL_PATTERNS.some((p) => p.test(text)) && !/\bpage\b|\bcheckout\b|\bbooking\b/i.test(text)) {
    return "non_functional";
  }
  if (DELIVERABLE_PATTERNS.some((p) => p.test(text))) {
    return "deliverable";
  }

  return "feature";
}

/**
 * True only for items representing actual product features or deliverables
 * suitable for scope approval and effort estimation.
 */
export function isBuildScopeKind(kind: RequirementKind): boolean {
  return kind === "feature" || kind === "deliverable";
}

/**
 * True for constraints, technology decisions, design preferences, and
 * non-functional quality rules (displayed separately from build scope!).
 */
export function isConstraintOrPreferenceKind(kind: RequirementKind): boolean {
  return (
    kind === "constraint" ||
    kind === "technology" ||
    kind === "design" ||
    kind === "non_functional"
  );
}

export const REQUIREMENT_KIND_LABEL: Record<RequirementKind, string> = {
  feature: "Feature",
  deliverable: "Deliverable",
  constraint: "Constraint",
  technology: "Technology",
  design: "Design preference",
  non_functional: "Quality requirement",
};
