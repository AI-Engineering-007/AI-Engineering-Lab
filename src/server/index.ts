import { resolve } from 'node:path';
import { Store } from './store.js';
import { createApp } from './app.js';

const host = process.env.LAB_HOST ?? '127.0.0.1';
const port = Number(process.env.LAB_PORT ?? 4317);
const development = process.argv.includes('--dev');
if (host !== '127.0.0.1') throw new Error('S01 поддерживает только LAB_HOST=127.0.0.1. LAN доступ пока закрыт.');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('LAB_PORT должен быть целым числом от 1024 до 65535.');
const directory = process.env.LAB_DATA_DIR ?? resolve('.local-data');
let store: Store | undefined;
try {
  store = new Store(directory);
  const app = await createApp({ store, origin: `http://${host}:${port}`, frontend: development ? 'dev' : 'production' });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { void app.close().then(() => process.exit(0)); });
  await app.listen({ host, port });
  console.log(`Agentic Engineering Lab: http://${host}:${port}`);
  console.log(`Данные: ${resolve(directory)}`);
} catch (error) {
  store?.close();
  console.error(error instanceof Error ? error.message : 'Не удалось запустить приложение.');
  process.exitCode = 1;
}
