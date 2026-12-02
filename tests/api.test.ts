import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/server/app';
import { Store } from '../src/server/store';
import { removeTestDirectory, testDirectory } from './helpers';

const origin = 'http://127.0.0.1:4317';
let directory: string;
let app: Awaited<ReturnType<typeof createApp>>;
let token: string;
beforeEach(async () => {
  directory = testDirectory('api-');
  app = await createApp({ store: new Store(directory), origin });
  token = (await app.inject({ url: '/api/bootstrap', headers: { host: '127.0.0.1:4317' } })).json().csrfToken as string;
});
afterEach(async () => { await app.close(); removeTestDirectory(directory); });
const headers = () => ({ host: '127.0.0.1:4317', origin, 'x-csrf-token': token, 'content-type': 'application/json' });
const input = () => ({ key: 'interview-answer', value: 'Fixture answer', expectedVersion: 0, mutationId: randomUUID() });

describe('S01 local API', () => {
  it('saves and returns actual persisted state', async () => {
    expect((await app.inject({ method: 'PUT', url: '/api/values', headers: headers(), payload: input() })).statusCode).toBe(200);
    const response = await app.inject({ url: '/api/bootstrap', headers: { host: '127.0.0.1:4317' } });
    expect(response.json().values['interview-answer'].value).toBe('Fixture answer');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('allows exactly one of two competing writes', async () => {
    const responses = await Promise.all(['A', 'B'].map(value => app.inject({ method: 'PUT', url: '/api/values', headers: headers(), payload: { ...input(), value } })));
    expect(responses.map(r => r.statusCode).sort()).toEqual([200, 409]);
    expect(responses.find(r => r.statusCode === 409)?.json().current.rowVersion).toBe(1);
  });
  it.each([
    { host: 'evil.example' }, { origin: 'https://evil.example' }, { origin: 'null' }, { 'x-csrf-token': 'wrong' }, { 'sec-fetch-site': 'cross-site' },
  ])('rejects untrusted request headers %j', async override => {
    const response = await app.inject({ method: 'PUT', url: '/api/values', headers: { ...headers(), ...override }, payload: input() });
    expect(response.statusCode).toBe(403);
  });
  it('rejects missing Origin/CSRF and non-JSON mutations', async () => {
    expect((await app.inject({ method: 'PUT', url: '/api/values', headers: { host: '127.0.0.1:4317' }, payload: input() })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: '/api/values', headers: { ...headers(), 'content-type': 'text/plain' }, payload: 'fixture' })).statusCode).toBe(415);
  });
  it('rejects protected/extra fields, oversized values and malformed JSON', async () => {
    for (const payload of [{ ...input(), assessedLevel: 'mastery' }, { ...input(), value: 'x'.repeat(50_001) }]) expect((await app.inject({ method: 'PUT', url: '/api/values', headers: headers(), payload })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/values', headers: headers(), payload: '{"broken"' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/values', headers: headers(), payload: JSON.stringify({ ...input(), value: 'x'.repeat(300_000) }) })).statusCode).toBe(413);
    const current = (await app.inject({ url: '/api/bootstrap', headers: { host: '127.0.0.1:4317' } })).json();
    expect(current.values['interview-answer'].rowVersion).toBe(0);
  });
  it('returns restrictive production headers', async () => {
    const response = await app.inject({ url: '/api/bootstrap', headers: { host: '127.0.0.1:4317' } });
    expect(response.headers['content-security-policy']).toContain("script-src 'self';");
    expect(response.headers['content-security-policy']).not.toContain('unsafe-inline');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });
});
