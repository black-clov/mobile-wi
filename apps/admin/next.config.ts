import type { NextConfig } from 'next';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';
const isDev = process.env.NODE_ENV !== 'production';

// SE-09: security headers on every back-office page.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  // Post, event and club photos are presigned object-storage URLs too (same origins as connect-src).
  `img-src 'self' data: blob: ${isDev ? 'http://localhost:9000' : 'https:'}`,
  "font-src 'self' data:",
  // Presigned object-storage URLs (uploads) live on another origin; https in production.
  `connect-src 'self' ${api} ${isDev ? 'http://localhost:9000 ws:' : 'https:'}`,
  "frame-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

// Hosted where the API has another site (Railway QA staging: two *.up.railway.app hosts), the browser would not
// send the API's SameSite=Lax refresh cookie, so every reload would sign staff out. There the back-office serves
// /api/v1 itself and forwards it to the API (set at build time; NEXT_PUBLIC_API_URL = the back-office's own URL).
const proxyTarget = process.env.API_PROXY_TARGET;

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true }, // lint runs separately (pnpm lint)
  async rewrites() {
    return proxyTarget ? [{ source: '/api/v1/:path*', destination: `${proxyTarget}/api/v1/:path*` }] : [];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          ...(isDev
            ? []
            : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
        ],
      },
    ];
  },
};

export default nextConfig;
