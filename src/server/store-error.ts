import type { LearnerValue } from '../shared/model.js';

export class StoreError extends Error {
  constructor(public status: number, public code: string, message: string, public current?: LearnerValue) { super(message); }
}
