import { describe, it, expect } from 'vitest';
import { runWithConcurrency } from '../asyncUtils';

describe('runWithConcurrency', () => {
  it('should resolve all tasks correctly', async () => {
    const tasks = [
      () => Promise.resolve(1),
      () => Promise.resolve(2),
      () => Promise.resolve(3),
    ];
    const results = await runWithConcurrency(tasks, 2);
    expect(results).toEqual([1, 2, 3]);
  });

  it('should handle empty task list', async () => {
    const tasks = [];
    const results = await runWithConcurrency(tasks, 2);
    expect(results).toEqual([]);
  });

  it('should propagate errors', async () => {
    const tasks = [
      () => Promise.resolve(1),
      () => Promise.reject(new Error('Test Error')),
      () => Promise.resolve(3),
    ];
    await expect(runWithConcurrency(tasks, 2)).rejects.toThrow('Test Error');
  });

  it('should respect concurrency limit (approximation)', async () => {
    // This is a basic functional test, strict concurrency timing is hard to test deterministically without fake timers
    let active = 0;
    let maxActive = 0;

    const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    const createTask = (id) => async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await delay(50);
        active--;
        return id;
    };

    const tasks = Array.from({ length: 10 }, (_, i) => createTask(i));
    const limit = 3;

    const results = await runWithConcurrency(tasks, limit);

    expect(results).toHaveLength(10);
    expect(maxActive).toBeLessThanOrEqual(limit);
  });
});
