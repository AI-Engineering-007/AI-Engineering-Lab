import { describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../src/client/api';
import { Learner } from '../src/client/learner';
import type { LearnerValue } from '../src/shared/model';

const empty: LearnerValue = { key: 'answer', kind: 'text', value: '', rowVersion: 0, updatedAt: null };
describe('S01 draft save queue', () => {
  it('saves edits made while an earlier save is in flight on top of its acknowledged version', async () => {
    const api = new Api('fixture');
    let acknowledge!: (value: LearnerValue) => void;
    const save = vi.spyOn(api, 'save').mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; })).mockImplementationOnce(async request => {
      expect(request.expectedVersion).toBe(1);
      expect(request.value).toBe('second fixture');
      return { ...empty, value: request.value, rowVersion: 2, updatedAt: '2026-12-02T00:00:00Z' };
    });
    const learner = new Learner({ answer: empty }, api);
    learner.edit('answer', 'first fixture'); const flight = learner.flush('answer');
    learner.edit('answer', 'second fixture');
    acknowledge({ ...empty, value: 'first fixture', rowVersion: 1, updatedAt: '2026-12-02T00:00:00Z' });
    await flight;
    expect(learner.getSnapshot().answer.text).toBe('second fixture');
    expect(learner.getSnapshot().answer.saved.value).toBe('second fixture');
    expect(learner.hasUnsaved()).toBe(false); expect(save).toHaveBeenCalledTimes(2);
  });
  it('retries the same mutation after a network failure without dropping newer text', async () => {
    const api = new Api('fixture');
    const save = vi.spyOn(api, 'save').mockRejectedValueOnce(new ApiError('offline', 'network_error')).mockImplementationOnce(async request => ({ ...empty, value: request.value, rowVersion: 1, updatedAt: '2026-12-02T00:00:00Z' })).mockImplementationOnce(async request => ({ ...empty, value: request.value, rowVersion: 2, updatedAt: '2026-12-02T00:00:00Z' }));
    const learner = new Learner({ answer: empty }, api);
    learner.edit('answer', 'first fixture'); await learner.flush('answer');
    expect(learner.getSnapshot().answer.status).toBe('error');
    learner.edit('answer', 'newer fixture'); await learner.flush('answer');
    expect(save.mock.calls[0][0].mutationId).toBe(save.mock.calls[1][0].mutationId);
    expect(save.mock.calls[2][0].expectedVersion).toBe(1);
    expect(learner.getSnapshot().answer.saved.value).toBe('newer fixture');
    expect(learner.hasUnsaved()).toBe(false);
  });
});
