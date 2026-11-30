/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === 'production';

let supabaseOrigin = '';
let supabaseWs = '';
try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '');
    supabaseOrigin = u.origin;
    supabaseWs = `wss://${u.host}`;
} catch {
    // validated at runtime in lib/supabase.js
}

// Pages Router injects inline bootstrap scripts, so 'unsafe-inline' is required
// for script-src unless a nonce-based setup is added later.
const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin} ${supabaseWs}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    // CSP is production-only: the dev server needs eval for hot reload.
    ...(isProd ? [{ key: 'Content-Security-Policy', value: csp }] : []),
];

module.exports = {
    poweredByHeader: false,
    reactStrictMode: true,
    async headers() {
        return [{ source: '/:path*', headers: securityHeaders }];
    },
};
