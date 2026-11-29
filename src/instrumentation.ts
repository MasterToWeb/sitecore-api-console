export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startSliceRunner } = await import('./lib/server/slice-runner');
    startSliceRunner();
  }
}
