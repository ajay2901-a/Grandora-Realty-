# Grandora Realty

A Vellore property website and admin dashboard built with Express, plain JavaScript, PostgreSQL and Supabase Storage.

[Website](https://grandora-realty.onrender.com/) · [Admin dashboard](https://grandora-realty.onrender.com/admin)

## Preview locally

Install Node.js 22.13 or newer and run

```sh
npm ci
npm run demo
```

Open [the website](http://127.0.0.1:3000) or [the admin dashboard](http://127.0.0.1:3000/admin). The local demo password is `grandora-demo`. Use fictional contact details. The demo binds to IPv4 loopback, ignores live credentials and refuses to run with `NODE_ENV=production`.

The six sample properties in `data/properties.json` come from the original repository. Images and some specifications are illustrative. [Image prompts and paths](docs/images.md) document the built-in image generation process. Demo changes persist in the ignored `.local/demo.json` and `.local/uploads`. To restore the samples, stop the server and move those two items to a backup folder. The demo never sends data to Supabase.

## Buyer workflow

- Search by locality, name, details, type and budget. Price filters use the numeric rupee amount. Properties without one sort last when sorting by price.
- Save properties or compare two or three across different searches. Both lists use this browser’s local storage.
- Open a listing to see its gallery, copy a direct link such as `/?property=1`, send a property enquiry or request a site visit. A requested visit still needs confirmation from the team.
- The enquiry form also works without a linked property. References use `GR-` followed by the enquiry ID.

## Admin workflow

1. Sign in at `/admin`. Sessions last up to eight hours and are held in memory. Refreshing the page requires signing in again.
2. Under **Properties**, add or edit a listing. Set the display price and numeric price separately. Upload up to eight JPG, PNG or WebP photos of up to 10 MB each. Set the cover or remove an image from the listing. Removing an image does not delete its storage object. Replace sample images and verify the property details before clearing the sample checkbox.
3. Under **Enquiries & visits**, search by reference, contact information, property, location or notes. Filter by lead status, visit status and follow-up date. Summary counts cover all loaded enquiries.
4. Confirm, reschedule, complete or cancel a visit, then save. All displayed visit and follow-up times use India Standard Time. Use WhatsApp or call the buyer to communicate changes. The dashboard does not send messages or automatic reminders.
5. Set a follow-up time or clear it when finished. The due filter refreshes every minute while the dashboard is open. Use **Refresh** to fetch new enquiries.
6. **Export CSV** downloads saved records matching the current filters, including contact details and internal notes. Keep downloads private.

## Deployment

### Supabase

Run [supabase/schema.sql](supabase/schema.sql) in the Supabase SQL editor **before deploying the new server**, including for an existing v2 installation. It creates the tables and public image bucket and adds `visit_at`, `visit_status` and `follow_up_at` to existing enquiries. Existing enquiries start with empty scheduling fields. Use a backup and a staging project for an existing production installation.

Configure the environment from [.env.example](.env.example). Keep the real `.env` out of Git.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Project URL |
| `GRANDORA_STORE_TOKEN` | Server credential for the deployed Edge Function |
| `SUPABASE_SERVICE_ROLE_KEY` | Only for the direct connection option described below |
| `SUPABASE_BUCKET` | `property-images` by default for direct connections |
| `ADMIN_PASSWORD` | Unique password, at least 12 characters |
| `JWT_SECRET` | Separate random secret, at least 32 characters |
| `PORT` | Provided by the hosting service or 3000 locally |
| `TRUST_PROXY_HOPS` | 0 for direct traffic. Set to the known number of trusted reverse proxies for IP limits. |

The live deployment uses the [grandora-store Edge Function](supabase/functions/grandora-store/index.ts). Render authenticates with a random server token. The function verifies its SHA-256 digest before processing any request. The Supabase service key stays in the function runtime. The function accepts only the listed property, enquiry and photo operations. Store only public property photos in the image bucket.

For a separate project or credential rotation, generate 36 random bytes encoded as base64url (48 characters) using a secure generator. Save the token only as `GRANDORA_STORE_TOKEN` on the server. Set `tokenDigest` in the function to the SHA-256 hex digest of the encoded string. Deploy both function files together using `supabase functions deploy grandora-store` with the target project selected. The [function configuration](supabase/config.toml) delegates authentication to the handler. Coordinate the token change with the web service restart. Never commit or log the actual token.

For a direct server connection without the Edge Function, leave `GRANDORA_STORE_TOKEN` empty and set `SUPABASE_SERVICE_ROLE_KEY` on the server. Never use either credential in the frontend.

### Render or another Node host

Set `NODE_ENV=production`, configure the variables above, leave the root directory at the project root and use `npm ci --omit=dev` to build. Run `npm start` and use `/api/health` for a process health check. The live server fails on missing credentials. Verify listing reads, a test enquiry and dashboard sign-in against the configured database separately.

The earlier JSON version’s `ADMIN_KEY` and `x-admin-key` routes are replaced by the authenticated admin dashboard. The server does not automatically import files on startup. The six sample listings from the previous live site were transferred once and marked as samples. Add verified listings and actual photos through the dashboard. The GitHub sample data contains no real customer records.

The repository root `index.html` forwards GitHub Pages traffic to Render. The Express application serves `public/index.html` directly. If the service URL changes, update the forwarding address and these links.

## Verification

```sh
npm test
npm run test:browser
```

The API tests start isolated temporary servers. The Playwright tests exercise search, saved properties, comparison, deep links, visit requests, follow-ups, filtered CSV download, logout and photo management on desktop and mobile. The browser tests use installed Google Chrome by default. With Playwright Chromium installed, set `BROWSER_CHANNEL=chromium`. Neither suite needs Supabase credentials.

## Operational limits

This version is designed for a small catalogue and one admin account. The UI loads the full catalogue and, after login, the full enquiry list. Rate limits are in memory per server instance. Plan server-side pagination, shared limits and individual staff accounts before scaling up.
