// Rewrites "resolved" URLs in package-lock.json from a private npm mirror (e.g. Artifactory/Nexus)
// to the public registry. Integrity hashes are unchanged because the tarballs are identical.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../package-lock.json', import.meta.url);
const PUBLIC = 'https://registry.npmjs.org/';
const lock = JSON.parse(readFileSync(file, 'utf8'));

let changed = 0;
for (const pkg of Object.values(lock.packages ?? {})) {
  if (typeof pkg.resolved !== 'string' || pkg.resolved.startsWith(PUBLIC)) continue;
  // Package paths always start at the scope ("@scope/name/-/...") or package name ("name/-/...").
  const match = pkg.resolved.match(/\/((?:@[^/]+\/)?[^/]+\/-\/[^/]+\.tgz)$/);
  if (!match) {
    console.warn(`Skipped (unrecognized URL): ${pkg.resolved}`);
    continue;
  }
  pkg.resolved = PUBLIC + match[1];
  changed++;
}

writeFileSync(file, `${JSON.stringify(lock, null, 2)}\n`);
console.log(`Rewrote ${changed} resolved URL(s) to ${PUBLIC}`);
