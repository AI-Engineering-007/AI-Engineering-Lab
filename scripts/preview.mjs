// Builds this checkout and serves it for manual review: `node scripts/preview.mjs --port 4410`.
// Preview data lives in .preview-data/ of this checkout, never in the learner's .local-data/.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const flag = process.argv.indexOf('--port');
const port = flag > 0 ? process.argv[flag + 1] : process.env.MULTICA_PORT;
if (!port) throw new Error('Укажи порт: node scripts/preview.mjs --port 4410');
if (port === '4317') throw new Error('Порт 4317 занят рабочей лабораторией. Выбери другой порт для превью.');

const run = (...args) => {
  const result = spawnSync(`npm ${args.join(' ')}`, { stdio: 'inherit', shell: true });
  if (result.status !== 0) throw new Error(`npm ${args.join(' ')} завершился с кодом ${result.status}`);
};
if (!existsSync('node_modules')) run('ci');
run('run', 'build');

process.env.LAB_HOST = '127.0.0.1';
process.env.LAB_PORT = port;
process.env.LAB_DATA_DIR = resolve('.preview-data');
// The server runs in this process, so stopping this process stops the preview.
await import('../dist/server/index.js');
