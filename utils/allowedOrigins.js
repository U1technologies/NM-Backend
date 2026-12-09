const DEFAULT_DEV_ORIGIN = 'http://localhost:3000';

const normalizeOrigin = (value) => value.trim().replace(/\/+$/, '');

/**
 * Builds the CORS origin allowlist from env.
 * ALLOWED_ORIGINS (comma-separated) takes precedence; FRONTEND_URL is kept for backwards
 * compatibility. When the host is an apex domain, its www variant is allowed too (and vice versa),
 * so the site keeps working whichever one the frontend is served from.
 */
const buildAllowedOrigins = (env = process.env) => {
  const configured = [env.ALLOWED_ORIGINS, env.FRONTEND_URL]
    .filter(Boolean)
    .flatMap((value) => value.split(','))
    .map(normalizeOrigin)
    .filter(Boolean);

  const origins = new Set([DEFAULT_DEV_ORIGIN]);
  for (const origin of configured) {
    origins.add(origin);
    try {
      const url = new URL(origin);
      if (url.hostname === 'localhost') continue;
      url.hostname = url.hostname.startsWith('www.') ? url.hostname.slice(4) : `www.${url.hostname}`;
      origins.add(normalizeOrigin(url.origin));
    } catch {
      // Not a valid URL: keep it as configured and skip the www counterpart.
    }
  }
  return [...origins];
};

module.exports = { buildAllowedOrigins };
