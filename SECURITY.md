# Security

OwnerHQ holds traffic data for every site it watches and controls who can see
it, so security reports are very welcome.

## Reporting a vulnerability

Please report it privately through GitHub: the repository's **Security** tab →
**Report a vulnerability**. Don't open a public issue. You'll get an answer
within a week, and credit in the release notes if you'd like it.

## Supported versions

The latest release. Fixes are not backported.

## How OwnerHQ protects itself

- **Sign-in:** one owner account. Password (scrypt, N=2^15) *and* an
  authenticator code (TOTP, with each code usable once). One generic error for
  every failure. Limited to 10 attempts an hour per address and 5 per 15
  minutes per email.
- **Setup:** only with a one-time token printed in the server log (or set by
  the operator); it is deleted once the owner exists.
- **Sessions:** a random token, stored only as a SHA-256 hash, in an
  `HttpOnly`, `Secure`, `SameSite=Strict`, `__Host-` cookie; 12 hours. Any
  session can be signed out from the Security page.
- **Requests that change things** must carry an `Origin` matching the
  dashboard, as well as the cookie.
- **Step-up:** downloading a backup takes a fresh authenticator code.
- **Secrets at rest:** the 2FA secret is encrypted (AES-256-GCM) with a key
  derived from `OWNERHQ_SECRET`. Site secret keys are stored as SHA-256 hashes.
- **Pages:** a strict Content-Security-Policy, no framing, no referrer.
- **Collector:** reports are accepted only when both the page address and the
  browser's `Origin` are on the site's listed domains; bodies are size-capped
  and rate-limited; CSV exports are guarded against formula injection.
- **Audit:** every sign-in, refusal, sign-out, site change, export and backup is
  logged with time and address.

## Known limits

- With `OWNERHQ_TRUST_PROXY` unset, OwnerHQ can't see client addresses, so
  per-address limits fall back to one shared limit. Run it behind a proxy.
- `script-src` allows `'unsafe-inline'` because Next.js inlines its
  bootstrap scripts. No user content is rendered as HTML.
- The `Origin` check on the collector stops other websites, not someone
  sending forged requests from a script. Treat browser analytics as an
  estimate; use server events for anything that matters.
