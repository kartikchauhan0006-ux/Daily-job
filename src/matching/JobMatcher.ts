import type { JobMatcher } from '../types.js';
import { DeterministicMatcher } from './deterministicMatcher.js';
import { AIMatcher } from './aiMatcher.js';

export type { JobMatcher };

/**
 * Factory: returns AIMatcher if OPENAI_API_KEY is set, otherwise DeterministicMatcher.
 * The application always has a working matcher.
 */
export function createMatcher(): JobMatcher {
  if (process.env['OPENAI_API_KEY']) {
    return new AIMatcher();
  }
  return new DeterministicMatcher();
}
