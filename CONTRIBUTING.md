# Contributing

Thanks for helping. A few things keep OwnerHQ small and trustworthy:

- **No new runtime dependencies** without a very good reason. Today there are
  five: Next.js, React, better-sqlite3, otpauth and qrcode.
- **Privacy is a feature.** Don't store IP addresses, full URLs with query
  strings, or anything that identifies a visitor across days. Don't add cookies
  or storage to the snippet.
- **The snippet stays under 2.5 KB** (a test enforces it).
- **Write it for the owner.** Screen text in plain words: what happened and
  what to do next.
- **Works on a phone.** Buttons and links at least 44px tall, nothing that only
  works on hover, no sideways scrolling at 375px wide.
- **Tests:** `npm run check` must pass. Add a test with any change to
  sign-in, ingest or stats.
- **Schema changes** go in a new migration in `src/lib/db.ts`; never edit an
  old one.

Security problems: please follow [SECURITY.md](SECURITY.md) instead of opening an issue.
