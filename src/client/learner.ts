import type { LearnerValue } from '../shared/model';
import { Api, ApiError } from './api';

export type Draft = {
  saved: LearnerValue; text: string;
  status: 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';
  error?: string; conflict?: LearnerValue;
};
type SaveRequest = { key: string; value: string; expectedVersion: number; mutationId: string };

// One page-level queue keeps drafts alive when Today and the lesson exchange places.
export class Learner {
  private snapshot: Record<string, Draft>;
  private listeners = new Set<() => void>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private requests = new Map<string, SaveRequest>();
  private flights = new Map<string, Promise<void>>();

  constructor(values: Record<string, LearnerValue>, private api: Api) {
    this.snapshot = Object.fromEntries(Object.entries(values).map(([key, saved]) => [key, { saved, text: saved.value, status: 'idle' }]));
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.snapshot;
  private update(key: string, draft: Draft) {
    this.snapshot = { ...this.snapshot, [key]: draft };
    this.listeners.forEach(listener => listener());
  }
  edit(key: string, text: string) {
    const old = this.snapshot[key];
    this.update(key, { ...old, text, status: old.status === 'conflict' ? 'conflict' : 'dirty', error: undefined });
    clearTimeout(this.timers.get(key));
    if (old.status !== 'conflict') this.timers.set(key, setTimeout(() => { void this.flush(key); }, 500));
  }
  async flush(key: string): Promise<void> {
    clearTimeout(this.timers.get(key));
    const running = this.flights.get(key);
    if (running) { await running; if (this.snapshot[key].status === 'dirty') await this.flush(key); return; }
    const draft = this.snapshot[key];
    if (draft.status === 'conflict' || !['dirty', 'error'].includes(draft.status)) return;
    const request = this.requests.get(key) ?? { key, value: draft.text, expectedVersion: draft.saved.rowVersion, mutationId: crypto.randomUUID() };
    this.requests.set(key, request);
    this.update(key, { ...draft, status: 'saving', error: undefined });
    const flight = (async () => {
      try {
        const saved = await this.api.save(request);
        this.requests.delete(key);
        const current = this.snapshot[key];
        this.update(key, { saved, text: current.text, status: current.text === saved.value ? 'saved' : 'dirty' });
      } catch (error) {
        const current = this.snapshot[key];
        if (error instanceof ApiError && error.current) {
          this.requests.delete(key);
          this.update(key, { ...current, status: 'conflict', conflict: error.current, error: error.message });
        } else this.update(key, { ...current, status: 'error', error: error instanceof Error ? error.message : 'Не удалось сохранить.' });
      }
    })();
    this.flights.set(key, flight);
    await flight;
    this.flights.delete(key);
    if (this.snapshot[key].status === 'dirty') await this.flush(key);
  }
  async flushAll() { await Promise.all(Object.keys(this.snapshot).map(key => this.flush(key))); }
  resolve(key: string, keepMine: boolean) {
    const draft = this.snapshot[key];
    if (!draft.conflict) return;
    this.requests.delete(key);
    this.update(key, { saved: draft.conflict, text: keepMine ? draft.text : draft.conflict.value, status: keepMine ? 'dirty' : 'saved' });
    if (keepMine) void this.flush(key);
  }
  hasUnsaved() { return Object.values(this.snapshot).some(draft => !['idle', 'saved'].includes(draft.status)); }
}
