import Fastify from 'fastify';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { positionSchema, saveValueSchema } from '../shared/model.js';
import { Store, StoreError } from './store.js';

export async function createApp(options: { store: Store; origin: string; frontend?: 'dev' | 'production' }) {
  const { store, origin } = options;
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024, trustProxy: false, requestTimeout: 15_000 });
  const allowedHost = new URL(origin).host;
  const csrfToken = randomBytes(32).toString('base64url');
  const production = options.frontend !== 'dev';
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    reply.header('Content-Security-Policy', `default-src 'self'; script-src 'self'${production ? '' : " 'unsafe-inline'"}; style-src 'self'${production ? '' : " 'unsafe-inline'"}; img-src 'self' data:; connect-src 'self'${production ? '' : ` ws://${allowedHost}`}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`);
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    if (request.headers.host?.toLowerCase() !== allowedHost || request.headers['sec-fetch-site'] === 'cross-site') return reply.code(403).send({ code: 'untrusted_host', message: 'Запрос не принадлежит локальному приложению.' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const token = request.headers['x-csrf-token'];
      if (request.headers.origin !== origin || typeof token !== 'string' || Buffer.byteLength(token) !== Buffer.byteLength(csrfToken) || !timingSafeEqual(Buffer.from(token), Buffer.from(csrfToken))) return reply.code(403).send({ code: 'csrf_rejected', message: 'Не удалось проверить источник запроса. Обнови страницу.' });
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) return reply.code(415).send({ code: 'json_required', message: 'Ожидается application/json.' });
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof StoreError) return reply.code(error.status).send({ code: error.code, message: error.message, current: error.current });
    const httpStatus = (error as { statusCode?: number }).statusCode;
    if (httpStatus === 413) return reply.code(413).send({ code: 'too_large', message: 'Запись слишком большая. Сохрани меньший фрагмент.' });
    if (httpStatus === 400) return reply.code(400).send({ code: 'invalid_json', message: 'Некорректный JSON запроса.' });
    return reply.code(500).send({ code: 'storage_error', message: 'Не удалось сохранить данные. Текст остаётся в этой вкладке; можно повторить или скачать его.' });
  });

  app.get('/api/health', async () => ({ status: 'ok' }));
  app.get('/api/bootstrap', async () => ({ lesson: store.lesson, glossary: store.glossary, contentWarning: store.contentWarning, values: store.values(), position: store.position(), csrfToken }));
  app.put('/api/values', async (request, reply) => {
    const parsed = saveValueSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'invalid_value', message: 'Проверь формат записи, размер текста и версию.' });
    return store.save(parsed.data);
  });
  app.put('/api/position', async (request, reply) => {
    const parsed = positionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'invalid_position', message: 'Некорректная позиция чтения.' });
    return store.savePosition(parsed.data);
  });
  app.addHook('onClose', async () => store.close());

  if (options.frontend === 'dev') {
    const { createServer } = await import('vite');
    const middie = (await import('@fastify/middie')).default;
    await app.register(middie);
    const vite = await createServer({ server: { middlewareMode: true, ws: { server: app.server } }, appType: 'custom' });
    app.use((req, res, next) => {
      if (req.url?.startsWith('/api/')) next();
      else vite.middlewares(req, res, next);
    });
    app.get('/*', async (request, reply) => {
      if (request.url.startsWith('/api/')) return reply.code(404).send({ message: 'Endpoint не найден.' });
      const html = await vite.transformIndexHtml(request.url, await readFile(resolve('index.html'), 'utf8'));
      return reply.type('text/html').header('Cache-Control', 'no-store').send(html);
    });
    app.addHook('onClose', async () => { await vite.close(); });
  } else if (options.frontend === 'production') {
    const fastifyStatic = (await import('@fastify/static')).default;
    await app.register(fastifyStatic, { root: resolve('dist/client'), prefix: '/', index: ['index.html'] });
  }
  return app;
}
