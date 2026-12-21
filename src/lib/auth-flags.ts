/**
 * Dev-only escape hatch: allows unauthenticated requests when explicitly
 * enabled via AUTH_DISABLED=true AND never in production builds or hosted runtimes.
 */
export function isDevAuthDisabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.AUTH_DISABLED === "true" &&
    !process.env.CF_PAGES &&
    !process.env.VERCEL
  );
}
