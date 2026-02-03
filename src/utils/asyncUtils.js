/**
 * Executes a list of async tasks with a specified concurrency limit.
 *
 * @param {Array<() => Promise<any>>} tasks - Array of functions that return promises.
 * @param {number} limit - Maximum number of concurrent tasks.
 * @returns {Promise<Array<any>>} - A promise that resolves with an array of results in the same order as the input tasks.
 */
export async function runWithConcurrency(tasks, limit) {
  const results = [];
  const executing = [];
  for (const task of tasks) {
    const p = task().then(result => {
      executing.splice(executing.indexOf(p), 1);
      return result;
    });
    results.push(p);
    executing.push(p);
    if (executing.length >= limit) {
      await Promise.race(executing);
    }
  }
  return Promise.all(results);
}
