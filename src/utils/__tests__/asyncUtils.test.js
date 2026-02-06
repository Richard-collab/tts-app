import { describe, it, expect, vi } from 'vitest';
import { runWithConcurrency } from '../asyncUtils';

describe('runWithConcurrency', () => {
  it('should run tasks with concurrency limit', async () => {
    const activeTasks = new Set();
    let maxConcurrent = 0;

    const createTask = (id, duration) => async () => {
      activeTasks.add(id);
      maxConcurrent = Math.max(maxConcurrent, activeTasks.size);
      await new Promise(resolve => setTimeout(resolve, duration));
      activeTasks.delete(id);
      return id;
    };

    const tasks = [
      createTask(1, 100),
      createTask(2, 100),
      createTask(3, 100),
      createTask(4, 100),
      createTask(5, 100),
    ];

    const limit = 2;
    const start = Date.now();
    const results = await runWithConcurrency(tasks, limit);
    const end = Date.now();

    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(maxConcurrent).toBeLessThanOrEqual(limit);
    // 5 tasks, 2 at a time, 100ms each.
    // Batch 1: 1, 2 (start 0, end 100)
    // Batch 2: 3, 4 (start 100, end 200)
    // Batch 3: 5 (start 200, end 300)
    // Total should be around 300ms.
    expect(end - start).toBeGreaterThanOrEqual(300);
  });

  it('should handle empty task list', async () => {
    const results = await runWithConcurrency([], 2);
    expect(results).toEqual([]);
  });

  it('should handle errors in tasks', async () => {
      const taskSuccess = async () => 'success';
      const taskFail = async () => { throw new Error('fail'); };

      const tasks = [taskSuccess, taskFail];

      try {
        await runWithConcurrency(tasks, 1);
      } catch (e) {
        expect(e.message).toBe('fail');
      }
  });

  it('should preserve order of results', async () => {
      const createTask = (id, duration) => async () => {
          await new Promise(resolve => setTimeout(resolve, duration));
          return id;
      };

      // Task 1 takes longer than Task 2
      const tasks = [
          createTask(1, 100),
          createTask(2, 10)
      ];

      const results = await runWithConcurrency(tasks, 2);
      expect(results).toEqual([1, 2]);
  });
});
