# OwnerHQ

A self-hosted control room for the people who run websites. One small server
watches every site you own: who visits and from where, which links they leave
by, what breaks, the sign-ups and sales your own servers report — plus who has
signed in to the control room itself, and a backup of all of it.

- **One container, one file.** Node and SQLite. No Postgres, Redis or queue to run.
- **Many sites.** Add a site, paste one script tag, and it reports.
- **Private by design.** No cookies, no stored IP addresses, no fingerprinting.
  Query strings are dropped. Visitors are counted with a hash that changes
  daily and can't be reversed. Global Privacy Control and Do Not Track are honoured.
- **Locked down.** A single owner account with a password *and* an authenticator
  code, rate-limited sign-in, 12-hour sessions, an access log, and a fresh code
  required before anyone downloads a backup.

MIT licensed.

## What you get

| Screen | What's on it |
| --- | --- |
| **Sites** | Every site, who's on it now, and the last 7 days at a glance |
| **Overview** | Visitors, views, outbound clicks, events, errors and revenue against the period before; a chart; top pages, referrers, campaigns, sources, outbound links, countries, devices, browsers and systems |
| **Pages** | Every page by views and visitors |
| **Events** | Named events, outbound clicks, errors and server events, with value, plus the latest 100 |
| **Settings** | The snippet, the site's domains, its secret key (rotate it), delete |
| **Security** | Signed-in sessions (sign any of them out) and the access log |
| **Backups** | Download the whole database; the latest 14 are kept on disk |
| **Export** | Any site and period as CSV |

## Run it

You need a server with Docker and a domain name pointing at it.

```sh
git clone https://github.com/brandongatz-cmyk/ownerhq && cd ownerhq/deploy
printf 'HQ_DOMAIN=hq.example.com\nOWNERHQ_SECRET=%s\n' "$(openssl rand -hex 32)" > .env
docker compose up -d
docker compose logs ownerhq | grep -A2 "setup token"
```

Open `https://hq.example.com`, paste the setup token, scan the QR code with an
authenticator app, and choose a password. Caddy fetches the HTTPS certificate.

**Keep `OWNERHQ_SECRET` safe** (a password manager is ideal). It encrypts the
2FA secret; if you lose it, you'll need to reset the owner account.

### Without Docker

Node 22.12 or newer:

```sh
npm ci && npm run build
cp -r .next/static .next/standalone/.next/static
OWNERHQ_SECRET=... OWNERHQ_DATA_DIR=/var/lib/ownerhq node .next/standalone/server.js
```

Put a reverse proxy with HTTPS in front of it. OwnerHQ's session cookie is
`Secure`, so plain HTTP sign-in only works on `localhost`.

### Settings

| Variable | |
| --- | --- |
| `OWNERHQ_SECRET` | **Required in production.** 32+ random characters. |
| `OWNERHQ_TRUST_PROXY` | `forwarded` behind Caddy, Traefik or nginx; `cloudflare` behind Cloudflare; empty if nothing is in front. |
| `OWNERHQ_SETUP_TOKEN` | Choose the one-time setup token instead of reading it from the log. |
| `OWNERHQ_DATA_DIR` | Where the database and backups live. `/data` in the image. |
| `PORT` | Defaults to 3000. |

**Why the proxy setting matters.** OwnerHQ only believes a forwarded address
when you tell it a proxy is there; otherwise anyone could invent one and dodge
the sign-in limit. With nothing trusted, it can't tell visitors apart by
address, so visitor counts are rough and the sign-in limit applies to everyone
at once. The dashboard shows a banner until this is set. With `cloudflare`,
make sure your server only accepts traffic from Cloudflare, or the header can
be forged.

## Connect a site

**1. The snippet**, in every page's `<head>` (the site's Settings tab has it
filled in):

```html
<script defer src="https://hq.example.com/t.js" data-site="PUBLIC_ID"></script>
```

It reports page views (single-page apps too), clicks on links to other sites,
and uncaught errors (five a page at most). It's under 2 KB and sets nothing in
the visitor's browser. Only pages on the site's listed domains are counted, so
copying the snippet elsewhere does nothing. If your site sends a
Content-Security-Policy, add your HQ address to `script-src` and `connect-src`.

From the page you can also send named events:

```js
ownerhq("signup_started", { plan: "pro" });
```

```html
<a href="/pricing" data-ohq-event="pricing_click">Pricing</a>
```

To send events before the script has loaded (it's `defer`), define the queue
first and they'll be sent once it arrives:

```html
<script>window.ownerhq = window.ownerhq || function () { (window.ownerhq.q = window.ownerhq.q || []).push(arguments) };</script>
```

**2. Server events (optional).** Things only your server knows — a sign-up, an
order — go to `/api/events` with the site's secret key, which is shown once
when you add the site:

```sh
curl -X POST https://hq.example.com/api/events \
  -H "Authorization: Bearer ohq_sk_..." -H "Content-Type: application/json" \
  -d '{"name":"purchase","user":"u_123","value_cents":4999,"props":{"plan":"pro"}}'
```

Fields: `name` (required), `user` (your id for the person; stored only as a
keyed hash), `value_cents`, `path`, `props` (up to 12 simple values), and `at`
(milliseconds, up to 30 days back). Send `{"events":[...]}` for up to 100 at once.

Copy-in helpers with no dependencies: [`clients/node/ownerhq.mjs`](clients/node/ownerhq.mjs)
and [`clients/python/ownerhq.py`](clients/python/ownerhq.py). Both send in the
background and never throw, so a slow or absent HQ can't hurt your app.

## What is stored

For each page view: the time, the path (no query string or fragment), the
referring site's hostname, any `utm_source`, `utm_medium` and `utm_campaign`,
device type, browser and operating system names, the country if Cloudflare
supplies it, and a visitor hash. The hash is an HMAC of the site, address and
browser with a salt that changes every day; old salts are deleted, so
yesterday's visitors can't be linked to today's. Addresses are never written down.

For outbound clicks, the destination's host and path only — affiliate tags and
other query parameters are dropped.

Bots and crawlers that say so are not counted.

## Develop

```sh
npm ci
npm run dev        # http://localhost:3000
npm run check      # types, lint, tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
