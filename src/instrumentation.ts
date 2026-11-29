/** Runs once when a Next.js server starts. Background jobs that must not depend on a page being open start here. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startSeismicRecorder } = await import('./lib/volcano-history');
  startSeismicRecorder();
}
