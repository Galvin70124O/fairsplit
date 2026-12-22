# Decisions

Choices already made, newest last.

- **2026-12-22, suggested payments:** exact minimum by bitmask DP for up to 15 people with open balances, largest-first above that. Why 15: time doubles per person (about 2 ms at 15 and 60 ms at 20 on a laptop), it runs on every Settle up load and blocks the server, and the free Render instance is much slower. The API returns `exact`, so the page never claims "fewest" for a fallback.
- **2026-12-22, public demo:** 5 starts per hour per address (hostel friends share one) and at most 30 workspaces, so a visitor can't fill the free database. No receipt uploads in demos for the same reason. The limiter is in memory; the cap is checked in the database, so it holds across restarts.
- **2026-12-22, visitor address:** on Render the limits use Cloudflare's `cf-connecting-ip`, not a `trust proxy` hop count, because Render doesn't document how many proxies it has. Check it after the first deploy.
- **2026-12-22, demo start limits:** `DEMO_STARTS_PER_HOUR` / `DEMO_STARTS_PER_DAY` (5 / 10) count only demos that were built, so a full or busy server doesn't use them up. A separate fixed limit (30 refused attempts per 15 minutes) stops hammering.
- **2026-12-22, Prisma sub-dependencies:** root `package.json` overrides `effect` and `deepmerge-ts` for `@prisma/config`, because Prisma 6.19.3 (the last 6.x) pins vulnerable versions and Prisma 7 is a large upgrade. Remove the override when Prisma is upgraded.
- **2026-12-22, unsafe settings:** a missing or development `JWT_SECRET` stops the production server, because running with a public key would let anyone sign in as anyone. A bad limit only warns and uses the default, so a typo can neither remove a limit nor take the site down. `db:seed` and `db:demo` run on this computer only, because they create accounts with a public password. If the live database is ever emptied again, building one demo recreates the categories.
