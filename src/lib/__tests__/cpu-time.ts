/**
 * Milliseconds of CPU time that `fn` takes in this process. Unlike the time on the clock, it
 * does not grow when other processes share the machine, so a limit on it measures the work and
 * not the load. Tests that guard against slow algorithms use it instead of Date.now().
 */
export function cpuMs(fn: () => unknown): number {
  const start = process.cpuUsage();
  fn();
  const used = process.cpuUsage(start);
  return (used.user + used.system) / 1000;
}

/** The same for a function that waits: time spent waiting is not counted. */
export async function cpuMsAsync(fn: () => Promise<unknown>): Promise<number> {
  const start = process.cpuUsage();
  await fn();
  const used = process.cpuUsage(start);
  return (used.user + used.system) / 1000;
}
