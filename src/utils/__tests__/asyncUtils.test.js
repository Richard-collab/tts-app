import { describe, it, expect } from 'vitest';
import { runWithConcurrency } from '../asyncUtils';

describe('runWithConcurrency', () => {
  it('should execute all tasks and return results in order', async () => {
    const tasks = [
      () => Promise.resolve(1),
      () => Promise.resolve(2),
      () => Promise.resolve(3),
    ];
    const results = await runWithConcurrency(tasks, 2);
    expect(results).toEqual([1, 2, 3]);
  });

  it('should handle empty task list', async () => {
    const results = await runWithConcurrency([], 2);
    expect(results).toEqual([]);
  });

  it('should respect concurrency limit', async () => {
    let activeCount = 0;
    let maxActive = 0;
    const task = async () => {
      activeCount++;
      maxActive = Math.max(maxActive, activeCount);
      await new Promise(resolve => setTimeout(resolve, 50));
      activeCount--;
      return 'done';
    };

    const tasks = Array(10).fill(task);
    await runWithConcurrency(tasks, 3);

    // Note: This test relies on setTimeout and might be flaky if system is extremely slow,
    // but logic should hold. We expect maxActive to reach 3 but not exceed it.
    expect(maxActive).toBeLessThanOrEqual(3);
    // It should also have reached 3 at some point if tasks are sufficient
    expect(maxActive).toBe(3);
  });

  it('should handle errors in tasks', async () => {
       const tasks = [
          () => Promise.resolve('ok'),
          () => Promise.reject(new Error('fail')),
       ];

       await expect(runWithConcurrency(tasks, 2)).rejects.toThrow('fail');
  });
});
