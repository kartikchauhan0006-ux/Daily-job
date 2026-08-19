/**
 * Text utilities shared by the normalizer, filter and relevance scorer.
 *
 * The old pipeline matched keywords with raw `String.includes()` against raw
 * HTML. That produced false positives ("ios" inside "Studios", "vite" inside
 * "invite") and let HTML attributes leak into skill matching. Everything here
 * is word-boundary aware and runs on plain text.
 */

/** Strip HTML tags/entities and collapse whitespace. */
export function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;|&rsquo;/gi, "'")
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Escape a literal string for safe use inside a RegExp. */
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const boundaryCache = new Map<string, RegExp>();

/**
 * Whole-word/phrase matcher.
 *
 * Uses lookarounds rather than `\b` so that terms containing punctuation
 * ("next.js", "node.js", ".net", "c++", "ci/cd") still match correctly —
 * `\b` behaves unintuitively next to non-word characters.
 */
export function wordRegex(term: string): RegExp {
  const cached = boundaryCache.get(term);
  if (cached) return cached;
  const re = new RegExp(`(?<![a-z0-9])${escapeRegex(term.toLowerCase())}(?![a-z0-9])`, 'i');
  boundaryCache.set(term, re);
  return re;
}

/** True when `term` appears in `haystack` as a whole word/phrase. */
export function hasWord(haystack: string, term: string): boolean {
  return wordRegex(term).test(haystack);
}

/** True when any of `terms` appears as a whole word/phrase. */
export function hasAnyWord(haystack: string, terms: readonly string[]): boolean {
  return terms.some((t) => hasWord(haystack, t));
}

/** Count how many of `terms` appear at least once (distinct terms, not occurrences). */
export function countDistinct(haystack: string, terms: readonly string[]): number {
  let n = 0;
  for (const t of terms) if (hasWord(haystack, t)) n++;
  return n;
}

/** True when any regex in `patterns` matches. */
export function matchesAny(text: string, patterns: readonly RegExp[]): RegExp | undefined {
  return patterns.find((p) => p.test(text));
}
