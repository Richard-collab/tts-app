import { describe, it, expect } from 'vitest';
import { runWithConcurrency } from '../asyncUtils';

describe('runWithConcurrency', () => {
  it('should execute tasks and return results in order', async () => {
    const tasks = [
      () => Promise.resolve(1),
      () => Promise.resolve(2),
      () => Promise.resolve(3)
    ];
    const results = await runWithConcurrency(tasks, 2);
    expect(results).toEqual([1, 2, 3]);
  });

  it('should limit concurrency', async () => {
    let running = 0;
    let maxRunning = 0;

    const task = (id) => async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise(resolve => setTimeout(resolve, 50));
      running--;
      return id;
    };

    const tasks = Array.from({ length: 10 }, (_, i) => task(i));
    const limit = 3;

    const results = await runWithConcurrency(tasks, limit);

    expect(results).toHaveLength(10);
    expect(maxRunning).toBeLessThanOrEqual(limit);
    expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('should handle empty task list', async () => {
    const results = await runWithConcurrency([], 5);
    expect(results).toEqual([]);
  });

  it('should handle tasks with different durations', async () => {
    const tasks = [
        () => new Promise(r => setTimeout(() => r('slow'), 100)),
        () => new Promise(r => setTimeout(() => r('fast'), 10)),
        () => Promise.resolve('instant')
    ];
    const results = await runWithConcurrency(tasks, 2);
    expect(results).toEqual(['slow', 'fast', 'instant']);
  });
});
