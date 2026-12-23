// Old reporting script. Nothing imports this anymore;
// RepoGraph should flag it as an orphan.
import { slugify } from './utils.js';

export function reportName(title) {
  return slugify(title) + '.csv';
}
