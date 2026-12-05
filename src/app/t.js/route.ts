import { SNIPPET } from "@/lib/snippet";

/**
 * The tracking snippet. Sites load it with:
 *   <script defer src="https://hq.example.com/t.js" data-site="PUBLIC_ID"></script>
 */
export function GET() {
  return new Response(SNIPPET, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
