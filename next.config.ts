import type { NextConfig } from "next";

/** Supabase Storage serves the optimised display copies; allow Next.js to resize them per device. */
const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const INVOICE_ASSETS = ["./src/assets/invoice/**/*", "./public/invoice-logo.png"];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // The invoice PDF renderer needs the regular React build, so it is loaded from node_modules
  // at run time rather than bundled.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Invoice fonts and logo, read from disk when an invoice is made. Ship them with every
  // server function that can make one (webhook, thank-you page, dashboard Orders tab).
  outputFileTracingIncludes: {
    "/api/stripe/webhook": INVOICE_ASSETS,
    "/purchase/thank-you": INVOICE_ASSETS,
    "/admin/orders": INVOICE_ASSETS,
    "/admin/orders/*/invoice": INVOICE_ASSETS,
  },
  experimental: {
    // Commission requests carry up to five reference photos, shrunk in the browser first.
    // Vercel accepts request bodies up to 4.5 MB.
    serverActions: { bodySizeLimit: "4.4mb" },
  },
  images: {
    // AVIF first for modern browsers, WebP as the fallback.
    formats: ["image/avif", "image/webp"],
    qualities: [75, 86, 92],
    deviceSizes: [480, 640, 828, 1080, 1280, 1600, 1920, 2560],
    imageSizes: [96, 160, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      ...(supabaseHost
        ? [{ protocol: "https" as const, hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
        : []),
      // Fallback for any hosted Supabase project (useful in preview deployments).
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
