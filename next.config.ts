import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * The dashboard holds everything an attacker would want about every site it
 * watches, so its pages get a strict policy: scripts, styles and data from
 * this origin only, no framing, no referrer leaks. Next.js inlines its
 * bootstrap scripts, hence 'unsafe-inline' for scripts; dev also needs eval.
 *
 * The tracking snippet (/t.js) and the collector (/api/collect) are the two
 * things other sites load, and they set their own CORS headers in their
 * route handlers; this policy governs pages rendered here, not those.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // One self-contained server in the Docker image (Dockerfile copies .next/standalone).
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CSP },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
