const NEGATION_PATTERNS = [
  /\bdo not\b/i,
  /\bdon['’]t\b/i,
  /\bdoes not\b/i,
  /\bdoesn['’]t\b/i,
  /\bdid not\b/i,
  /\bdidn['’]t\b/i,
  /\bwill not\b/i,
  /\bwon['’]t\b/i,
  /\bcannot\b/i,
  /\bcan['’]t\b/i,
  /\bshould not\b/i,
  /\bshouldn['’]t\b/i,
  /\bmust not\b/i,
  /\bnot want\b/i,
  /\bnot need\b/i,
  /\bnot include\b/i,
  /\bnot use\b/i,
  /\bnot support\b/i,
  /\bnever\b/i,
  /\bwithout\b/i,
  /\bexclude[sd]?\b/i,
  /\bexclusion\b/i,
  /\bout of scope\b/i,
  /\bnot supported\b/i,
  /\bnot offered\b/i,
  /\bnot included\b/i,
  /\bavoid\b/i,
  /\bno\s+(?:[a-z]+\s+){0,1}(?:payment|stripe|login|sso|portal|billing|app|integration|ads|tracking|email|sms)\b/i,
];

/**
 * Shared client-safe negation cue detector used by both server semantic
 * verification and client scope-exclusion grouping.
 */
export function findNegationCue(text: string): string | null {
  for (const pattern of NEGATION_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      return match[0].trim();
    }
  }
  return null;
}
