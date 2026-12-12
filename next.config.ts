import type { NextConfig } from "next";

const origin = (u?: string) => { try { return u ? new URL(u).origin : ""; } catch { return ""; } };
const isDev = process.env.NODE_ENV !== "production";
const https = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://");
const supabase = origin(process.env.NEXT_PUBLIC_SUPABASE_URL), storage = origin(process.env.NEXT_PUBLIC_STORAGE_URL);

/**
 * Content-Security-Policy for the PUBLIC storefront (statically/ISR rendered, so a per-request nonce is impossible; 'unsafe-inline' is needed
 * for Next.js bootstrap scripts). The Admin console gets a strict nonce-based CSP from src/proxy.ts. See docs/SECURITY_CSP.md. Third parties allowed: Razorpay Checkout + the project's Supabase origin only.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com https://verify.msg91.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${storage} ${supabase} https://*.razorpay.com`.replace(/\s+/g, " "),
  `media-src 'self' data: blob: ${storage} ${supabase}`.replace(/\s+/g, " "),
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} https://api.razorpay.com https://lumberjack.razorpay.com https://checkout.razorpay.com https://verify.msg91.com https://control.msg91.com https://api.msg91.com`.replace(/\s+/g, " "),
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  "form-action 'self'", "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'",
  ...(https ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{
      source: "/((?!admin(?:/|$)).*)",
      headers: [{ key: "Content-Security-Policy", value: csp }],
    }, {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com")' },
        ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
      ],
    }];
  },
};

export default nextConfig;