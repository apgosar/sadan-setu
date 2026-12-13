/**
 * Where a page that crashed in the browser reports it. For now the browser console (the server logs its own side with
 * the same digest); an error-tracking service can be plugged in here later without touching the pages.
 */
export function logClientError(error: Error & { digest?: string }) {
  console.error('Page error', error.digest ?? '', error) // eslint-disable-line no-console -- the one place a page error is reported
}
