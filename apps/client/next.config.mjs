const mixpanelApiHost = process.env.MIXPANEL_API_HOST ?? 'https://api-js.mixpanel.com';

/** @type {import('next').NextConfig} */
const nextConfig = {
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  reactStrictMode: false,
  sassOptions: { silenceDeprecations: ['legacy-js-api'] },
  async rewrites() {
    return [
      {
        source: '/mp/lib/:path*',
        destination: 'https://cdn.mxpnl.com/libs/:path*'
      },
      {
        source: '/mp/:path*',
        destination: `${mixpanelApiHost}/:path*`
      }
    ];
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }
        ]
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'browsing-topics=(), camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
          ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : [])
        ]
      }
    ];
  }
};

export default nextConfig;
