/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  // the server-only PIN list must be shipped with the functions that read it
  experimental: { outputFileTracingIncludes: { "/api/address/*": ["./data/pins.json"], "/api/checkout/*": ["./data/pins.json"] } },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**.supabase.co", pathname: "/storage/v1/object/public/**" }],
    minimumCacheTTL: 31536000,
    formats: ["image/webp"],
  },
  async headers() {
    return [
      // Public pages: cached at Vercel's edge for 60s (+ stale-while-revalidate). Private/dynamic routes are excluded.
      {
        source: "/:path((?!admin|api|account|checkout|cart|track|search|login|auth|payment|webhook|_next)[^/.]*)/:rest*",
        headers: [{ key: "Cache-Control", value: "public, s-maxage=60, stale-while-revalidate=120" }],
      },
      {
        source: "/",
        headers: [{ key: "Cache-Control", value: "public, s-maxage=60, stale-while-revalidate=120" }],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
module.exports = nextConfig;
