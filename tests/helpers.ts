import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const root = resolve('.test-data');
export function testDirectory(prefix: string) {
  mkdirSync(root, { recursive: true });
  return mkdtempSync(resolve(root, prefix));
}
export function removeTestDirectory(directory: string) {
  const absolute = resolve(directory);
  if (!absolute.startsWith(root + sep)) throw new Error('Cleanup must stay within the test-data directory');
  rmSync(absolute, { recursive: true, force: true });
}
