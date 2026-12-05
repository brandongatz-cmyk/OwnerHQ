/**
 * What a request says about who sent it: address, country and device.
 * Header reading only; nothing here is stored as-is (see ingest.ts).
 */
import { trustProxy } from "./config.ts";

type Headerish = { get(name: string): string | null };

/** The client's address, believing a proxy only when OWNERHQ_TRUST_PROXY says to. */
export function clientIp(headers: Headerish): string {
  const mode = trustProxy();
  if (mode === "cloudflare") {
    const cf = headers.get("cf-connecting-ip")?.trim();
    if (cf) return cf;
  }
  if (mode === "forwarded" || mode === "cloudflare") {
    // The rightmost entry is the one your own proxy added; anything to its left
    // came from the client and could be made up.
    const xff = headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).at(-1);
    if (xff) return xff;
    const real = headers.get("x-real-ip")?.trim();
    if (real) return real;
  }
  // Without a trusted proxy there is no header to believe. Next.js does not
  // expose the socket address to route handlers, so every request shares one
  // bucket: the sign-in throttle still holds, it just holds for everyone.
  return "direct";
}

/** Two-letter country, only from a proxy that is trusted to say it. */
export function country(headers: Headerish): string {
  if (trustProxy() !== "cloudflare") return "";
  const c = (headers.get("cf-ipcountry") ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : "";
}

export interface Device {
  device: "mobile" | "tablet" | "desktop" | "bot" | "";
  browser: string;
  os: string;
}

/**
 * A coarse reading of the user agent: enough for "phones vs desktops" and
 * "which browsers", without a dependency or a fingerprint. Order matters:
 * Edge and Opera say "Chrome", Chrome says "Safari", iPads may say "Mac".
 */
export function parseUserAgent(ua: string): Device {
  const s = ua || "";
  if (!s) return { device: "", browser: "", os: "" };
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python-requests|go-http-client/i.test(s)) {
    return { device: "bot", browser: "", os: "" };
  }
  const os = /windows nt/i.test(s)
    ? "Windows"
    : /iphone|ipad|ipod/i.test(s)
      ? "iOS"
      : /android/i.test(s)
        ? "Android"
        : /cros/i.test(s)
          ? "ChromeOS"
          : /mac os x|macintosh/i.test(s)
            ? "macOS"
            : /linux/i.test(s)
              ? "Linux"
              : "Other";
  const browser = /edg\//i.test(s)
    ? "Edge"
    : /opr\/|opera/i.test(s)
      ? "Opera"
      : /samsungbrowser/i.test(s)
        ? "Samsung Internet"
        : /firefox|fxios/i.test(s)
          ? "Firefox"
          : /chrome|crios/i.test(s)
            ? "Chrome"
            : /safari/i.test(s)
              ? "Safari"
              : "Other";
  const tablet = /ipad|tablet/i.test(s) || (/android/i.test(s) && !/mobile/i.test(s));
  const mobile = !tablet && /mobi|iphone|ipod|android/i.test(s);
  return { device: tablet ? "tablet" : mobile ? "mobile" : "desktop", browser, os };
}

/**
 * True when a state-changing request came from this dashboard's own pages.
 * Session cookies are SameSite=Strict already; this is the second lock, so a
 * form on another site cannot act with the owner's session.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    // X-Forwarded-Host is only believed when a trusted proxy set it.
    const forwarded = trustProxy() === "off" ? null : request.headers.get("x-forwarded-host");
    const host = forwarded ?? request.headers.get("host") ?? "";
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
