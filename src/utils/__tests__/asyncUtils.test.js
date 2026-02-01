import { describe, it, expect, vi } from 'vitest';
import { runWithConcurrency } from '../asyncUtils';

describe('runWithConcurrency', () => {
  it('should execute all tasks and return results in order', async () => {
    const tasks = [
      () => Promise.resolve(1),
      () => Promise.resolve(2),
      () => Promise.resolve(3)
    ];

    const results = await runWithConcurrency(tasks, 2);
    expect(results).toEqual([1, 2, 3]);
  });

  it('should respect the concurrency limit', async () => {
    let running = 0;
    let maxRunning = 0;

    const createTask = (duration) => async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise(resolve => setTimeout(resolve, duration));
      running--;
      return duration;
    };

    const tasks = [
      createTask(50),
      createTask(50),
      createTask(50),
      createTask(50),
      createTask(50)
    ];

    const limit = 2;
    await runWithConcurrency(tasks, limit);

    expect(maxRunning).toBeLessThanOrEqual(limit);
  });

  it('should handle empty task list', async () => {
    const results = await runWithConcurrency([], 2);
    expect(results).toEqual([]);
  });

  it('should handle errors in tasks', async () => {
    const tasks = [
      () => Promise.resolve('success'),
      () => Promise.reject(new Error('failed'))
    ];

    await expect(runWithConcurrency(tasks, 2)).rejects.toThrow('failed');
  });
});
