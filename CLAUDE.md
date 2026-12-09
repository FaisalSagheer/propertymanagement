# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Tenure (the visible brand; the repo and `propertypro` in package.json keep the old name, as do localStorage keys, upload folders and `PropertyProError`, which are not renamed because that would reset saved preferences and orphan uploaded files): a property management SaaS built on the Next.js App Router (Next 16, React 19, TypeScript), MongoDB/Mongoose 8, Auth.js (`next-auth` v5 beta), Stripe, Tailwind 4 and Radix/shadcn UI. Path alias `@/*` → `src/*`.

## Commands

```bash
npm install
npm run dev              # dev server on http://localhost:3001 (not 3000)
npm run build
npm run lint             # next lint
npm run seed:demo        # tsx src/scripts/seed-demo-accounts.ts
npm run seed:demo-data   # tsx src/scripts/seed-demo-data.ts
npx tsc --noEmit         # type-check; the build will NOT catch type errors
```

Other one-off scripts in `src/scripts/` and `scripts/` are run directly with `npx tsx <file>` / `node <file>`.

**The README is partly stale.** `npm test`, `test:unit/integration/e2e`, `seed:settings`, `setup:unified-settings`, `scripts/setup-admin.js`, `.env.example` and `server.js` (used by `npm start`) do not exist in this repo. Don't rely on them.

**Tests:** a few Jest-style tests exist (`src/app/api/**/__tests__/route.test.ts`, `src/lib/tests/*.test.ts`) but Jest is not installed or configured. `src/lib/tests/README.md` describes the setup needed (jest, ts-jest, `moduleNameMapper` for `@/`). Once it is configured, run a single test with `npx jest path/to/file.test.ts`.

**Environment:** config is read from `.env` / `.env.local` (git-ignored). `MONGODB_URI` is required at import time by `src/lib/auth.ts`. OAuth providers (Google/GitHub) are only registered when their client ID/secret are set. Other groups: Stripe, SMTP/email, Cloudflare R2 (or AWS S3), feature flags (`ENABLE_*`), late-fee defaults.

## Architecture

### Request flow and auth
- `src/lib/auth.ts` sets up NextAuth with the MongoDB adapter plus a Credentials provider; the session callback resolves the user's role and puts `role` and `permissions` on `session.user`.
- API routes live under `src/app/api/**/route.ts`. The standard guard is `withRoleAndDB([UserRole.ADMIN, UserRole.MANAGER])(async (user, request, context) => …)` from `src/lib/api-utils.ts`. It connects to the DB, checks the session, resolves the role and passes an `AuthenticatedUser`. Some routes call `auth()` directly instead. Use the response helpers from the same file (`createSuccessResponse`, `createErrorResponse`, `handleApiError`, `parsePaginationParams`/`paginateQuery`, `parseRequestBody`) and Zod schemas from `src/lib/validations.ts` (`validateSchema`).
- There is no Next.js `middleware.ts`; `src/middleware/` holds an audit helper, not route middleware. Page protection happens in layouts/components and the API guards.

### Roles and permissions (`src/lib/auth/`)
- Three built-in roles in `src/types/index.ts`: `admin`, `manager`, `tenant`. Admins can also create **custom roles** (`Role` model), each with `inheritsFrom` a built-in role and a `permissions` array.
- `resolve-role.ts` maps a custom role to its effective built-in role, so guards only ever compare against the enum. Built-in roles resolve with `permissions: []`. The session's `role` is ALREADY the effective built-in role; the name actually stored on the user is `session.user.assignedRole`. Always resolve from `assignedRole ?? role` (as `withRoleAndDB` and `requireRole` do), or a custom role silently loses its permissions and its `property_view_all` scope lift.
- `require-permission.ts` / `permissions.ts`: `requirePermission(user, "x_action")` gives finer control *within* a role-gated route. Admin is always allowed, built-in manager is allowed, and custom roles must hold the permission or its `*_management` parent.
- `property-scope.ts`: non-admins only see properties they own (`ownerId`, set to the creator) or are assigned to (`managerId`/`assignedAgentId`), unless they hold `property_view_all`. Apply `applyPropertyScope` / `canViewAllProperties` to any property-related query.

### Data layer
- Mongoose models are in `src/models/`, re-exported from `src/models/index.ts` (import from `@/models`). Units are **embedded in `Property.units`** (max 1000), not a separate collection; `/api/units` aggregates over properties.
- DB connection: `src/lib/mongodb.ts` (default `connectDB`, also `connectToDatabase`), re-exported by `src/lib/db.ts` and `api-utils.ts`; it uses a cached global connection.
- Business logic lives in `src/lib/services/*.service.ts`: payments/invoices/receipts, lease lifecycle and expiration, late fees, proration, recurring payments, payment↔lease sync, calendar, messaging, email. Route handlers should call into these rather than re-implement them.

### Billing (two separate systems)
- **Tenant rent payments:** Stripe (`src/lib/stripe*.ts`, `src/app/api/stripe/*`, `src/app/api/payments`, invoice/payment services).
- **Manager account plans** (what a client pays the admin for a manager account): `src/lib/billing/` and `src/app/api/billing/*`, models `ManagerAccount`/`ManagerPayment`. The plan catalogue is a const in `src/lib/billing/plans.ts` (GBP, placeholder prices); plan `id`s are persisted, so renaming one needs a migration.

### Other
- File uploads: `src/lib/file-upload.ts` writes to local `public/uploads` by default. Its `UPLOAD_STORAGE_PROVIDER=cloud` branch is a stub. Real cloud storage is Cloudflare R2 via `src/lib/r2.ts` / `src/lib/r2-server.ts`, used by the `/api/upload/*` routes. R2 hostnames are allowed in `next.config.ts` `images.remotePatterns`.
- i18n: JSON message files per namespace in `src/locales/{en,de,es,fr}/`, aggregated by `src/locales/index.ts` and served through `localization.service.ts`, `LocalizationProvider` and the `use-localization` hook. When adding UI strings, add keys to all four locales.
- Cron: `src/app/api/cron/check-leases` triggers lease expiration and is guarded by `checkCronAuth` (`src/lib/auth/cron-auth.ts`): callers must send `Authorization: Bearer $CRON_SECRET`, and the route refuses to run if `CRON_SECRET` is unset.
- Landing page (`src/app/page.tsx`, server component; signed-in visitors are redirected by cookie): motion lives in `src/components/landing/landing-motion.tsx` (GSAP + ScrollTrigger, **Lenis is the only smooth-scroll engine**, driven from GSAP's ticker; never add a second one). Hidden "start" states exist only under `html.motion-ok` (added by an inline script when motion is allowed, removed by a 5 s failsafe or by the component), so no-JS and `prefers-reduced-motion` visitors get the full static page. Headings that reveal word by word use `SplitWords` (full sentence in `aria-label`, split words `aria-hidden`). Markup hooks are `data-*` attributes (`data-split`, `data-reveal`, `data-hero`, `data-px/pxy/scale`, `data-clip`, `data-laptop`, `data-float`, `data-scroll-to`); give each animated property one owner. Icons are Solar via `@iconify-icons/solar` (CC BY 4.0, credited on the page). No footer, logo wall or testimonials by design until real proof exists (`TESTIMONIALS` is empty; avatars must be real photos). Three.js was considered and declined.
- Stripe webhooks (`/api/billing/webhook` for manager plans, `/api/stripe/webhook` for tenant rent; `/api/payments/webhook` is only a re-export of the latter, so there is one implementation. The handlers in `src/lib/stripe.ts` `handleWebhookEvent` are no longer reachable from any route): each verifies the signature on the raw body, then claims the event id through `claimStripeEvent` (`src/lib/stripe-events.ts`, `StripeEvent` model, 30-day TTL) so a redelivery is skipped, and releases the claim if the handler throws so Stripe's retry runs. In the billing webhook `ManagerAccount` is the source of truth; `syncSubscriptionState` mirrors it onto `User.subscription` and the `Subscription` record after every change. Handlers re-read the subscription/invoice from Stripe rather than trusting a possibly stale payload.
- Guarded routes (`src/lib/auth/route-guards.ts`): seed/demo/debug routes (`/api/seed/*`, `/api/demo-data`, `/api/auth/session-debug`) answer 404 in production unless `ENABLE_DEMO_ROUTES=true`; `DELETE /api/demo-data` also needs `{"confirm":"DELETE ALL DATA"}`. `POST /api/setup/create-admin` needs the `x-setup-token` header to match `SETUP_TOKEN` (24+ chars) and is off when unset.
- Sign-in throttling: `authorize` in `src/lib/auth.ts` calls `checkLoginAllowed` BEFORE verifying the password and `recordLoginFailure`/`recordLoginSuccess` after (`src/lib/auth/login-throttle.ts`, `LoginAttempt` model, counts in MongoDB with a TTL so they hold across serverless instances). Failed attempts are counted per email+IP (5), per email (10) and per IP (30) in 15 minutes; a tripped key locks for 15 minutes and even the correct password is refused (`TooManyAttempts`, code `too_many_attempts`, which the sign-in form shows). Fails open if the store errors. Only `x-vercel-forwarded-for`/`x-real-ip`/`x-forwarded-for` identify the IP, so behind a proxy that does not set them the per-IP and per-pair counters are skipped. The older in-memory `src/lib/rate-limit.ts` is per-instance and only used by the settings routes.
- Request limits: `consumeRateLimits` (`src/lib/auth/request-limit.ts`) caps public endpoints by volume, sharing the sign-in throttle's MongoDB store. `POST /api/auth/forgot-password`: 3 per email and 10 per IP per hour (each request can send a real email). `POST /api/auth/register`: 5 per email and 10 per IP per hour, counting junk requests too. A refused request is not counted, returns 429 with `Retry-After`, applies identically to real and made-up emails, and the check fails open if the store errors. Reuse it (`LimitRule`) for any new public endpoint that sends email or creates records.
- Breached passwords: `checkPasswordBreached` (`src/lib/auth/password-breach.ts`) runs after the length rule on every endpoint that sets a password (register, reset, setup, create-admin, `POST /api/users`). It checks a built-in blocklist (including the public demo passwords) then Have I Been Pwned's k-anonymity range API, and fails OPEN if the service is unreachable. `DISABLE_BREACHED_PASSWORD_CHECK=true` skips the online check.
- Passwords: the length rule lives in `src/lib/auth/password-policy.ts` (shared by sign-up, reset, setup and the forms). `User.password` keeps its looser model-level `minlength` so seed scripts still work; enforce the policy at API boundaries.
- Money routes (`src/lib/auth/payment-access.ts`, `stripe-access.ts`): every payment, lease-billing, ledger and Stripe payment-method route is behind `withRoleAndDB`. Staff scope comes from the record's parent property (`staffCanAccessProperty/Lease/Tenant/PaymentDoc`, `loadPaymentForStaff`); a tenant may only touch their own records (`ownStripeIdentity` gives their Stripe customer/ids). Out-of-scope ids answer 404, not 403. `POST /api/payments/[id]/process` never trusts the client: it needs the payment's own `stripePaymentIntentId`, retrieves the intent from Stripe, checks its `paymentId` metadata and `succeeded` status, records `amount_received`, and is idempotent. `GET /api/payments/stream` (SSE) is login-only, delivers each event only to the payment's tenant, an admin, or a manager whose properties include it, and caps open streams (5 per user, 500 total). Connections live in process memory, so on serverless use a shared channel for reliable delivery.
- Search input: wrap any user text going into `$regex` / `new RegExp` with `escapeRegex` (`src/lib/escape-regex.ts`); unescaped, `[` is a 500 and `(a+)+$` is a ReDoS.
- Brand assets: the mark is `public/images/logo-mark.svg` (also `src/app/icon.svg`); wordmarks `public/images/tenure-logo-light.png` (dark text, for the LIGHT theme) and `tenure-logo-dark.png` (white text, for the DARK theme and dark backgrounds like the landing hero); `src/app/favicon.ico` and `apple-icon.png` are picked up by Next automatically; PWA icons are `public/icons/icon-*.png`. The page brand name is the `BRAND` const in `src/app/page.tsx`.
- Client state: Zustand stores in `src/stores/`; hooks in `src/hooks/`; UI primitives (shadcn) in `src/components/ui/`.
- `next.config.ts` sets `typescript.ignoreBuildErrors: true` and proxies PostHog under `/ingest/*`.
