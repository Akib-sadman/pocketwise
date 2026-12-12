import { respondError } from '../lib/respond.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// The auth cookie is SameSite=None, so a page on another site can make a browser send it with a cross-site POST
// (a multipart form needs no preflight). Browsers always attach Origin to such a request, so a state-changing
// request whose Origin is neither a known frontend nor the host the request itself arrived on is refused.
// Requests with no Origin (native apps, curl, server-to-server) are not browser CSRF and pass.
export function rejectForeignOrigin(allowedOrigins) {
  const allowed = new Set(allowedOrigins)
  return (req, res, next) => {
    const origin = req.headers.origin
    if (!origin || SAFE_METHODS.has(req.method) || allowed.has(origin)) return next()
    try {
      // x-forwarded-host covers the web app's /api/v1 rewrite, where the browser's Origin is the frontend itself.
      if (new URL(origin).host === (req.headers['x-forwarded-host'] || req.headers.host)) return next()
    } catch {}
    return respondError(req, res, 403, 'Cross-site request refused')
  }
}
