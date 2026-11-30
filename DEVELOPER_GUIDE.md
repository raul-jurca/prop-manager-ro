# Developer Guide — Prop Manager

Welcome aboard. This is the short version of how the app works and how it's put together — enough to get you productive without drowning you in detail. When you need the exhaustive reference (exact file paths, every type, every rule), that lives in `ui/CLAUDE.md`. This doc is the mental model that makes `ui/CLAUDE.md` make sense.

---

## What we're building

A **property-management system for short-term rentals** in the Romanian market. Think of it as the back office that gets a property from "an owner signed up" to "the listing is live on Booking/Airbnb."

Four kinds of people use it, and the whole app is shaped around handing work between them:

- **Owners** — sign up their properties and watch the results (calendar, revenue, guest messages). They don't edit listings.
- **Agents** — do the actual listing prep: photos, descriptions, pricing, house rules, documents. They build the listing but can't approve it.
- **Publishing Managers** — quality gate. They review what agents submit and either approve it, send it back, or suspend it.
- **Org Admins / System Admins** — run the org (users, branding, limits) or run the whole platform (all tenants).

If you remember one thing: **the app is a pipeline with a built-in separation of duties.** The person who builds a listing is never the person who approves it.

---

## How the app behaves (the one flow that matters)

Everything orbits the **listing lifecycle**. A listing moves through states, and _who_ can move it _where_ is strictly enforced:

```
   AGENT builds it                MANAGER reviews it
  ┌──────────────┐              ┌──────────────────┐
  │ DRAFT         │              │                  │
  │ IN_PROGRESS   │ ── submit ─▶ │  PENDING_APPROVAL │
  │ RETURNED_TO_  │  (only when  │                  │
  │   AGENT       │   100% done) └────────┬─────────┘
  └──────────────┘                        │
        ▲                    ┌────────────┼─────────────┐
        │                    ▼            ▼             ▼
        └──── returned ── RETURNED    APPROVED      SUSPENDED
                                          │
                                          ▼
                                        LIVE  (pushed to OTAs — future phase)
```

The important behaviors:

- **An agent can only submit when the listing is 100% complete.** There's a 7-section checklist (general info, photos, amenities, pricing, house rules, calendar, documents). Every section has a concrete "done" rule — e.g. at least 10 photos, a description of a certain length, all required documents uploaded. Until all seven are green, the submit button stays disabled.
- **Agents never approve their own work.** Submitting hands the listing to the publishing manager's queue.
- **Managers make the call**: approve it, return it to the agent (with a reason), or suspend it (with a reason). Returning kicks it back to the agent to fix and resubmit.
- **Going "LIVE"** queues the OTA push in the real API (`VITE_USE_MOCKS=false`): the channels sync through the API's channel adapters — only a **sandbox** adapter exists today, so nothing reaches a real OTA. In demo mode the mock data seeds some listings as already live.

When you touch listing logic, respect the state machine. Don't let a role do a transition it shouldn't, and don't weaken the "must be 100% complete to submit" gate.

---

## How it's built (the stack, briefly)

- **React + Vite + TypeScript**, deployed to **Cloudflare Workers**.
- **TanStack Router** for routing — routes are **files** in `src/routes/`, named to match the URL. Add a file, get a route.
- **TanStack Query** for anything that comes from "the server."
- **Tailwind + shadcn/ui** components for the UI (`src/components/ui/` is the primitive library — you'll mostly compose these, not write them).
- **react-hook-form + Zod** for every form.
- **i18next** for translations (English + Romanian).

One thing that trips people up: the Vite/build plumbing is owned by a shared config package (`@lovable.dev/vite-tanstack-config`). **Don't re-add router/React/Tailwind plugins to `vite.config.ts`** — they're already handled.

### The big "for now" caveat: there's no backend yet

By default (**demo mode**, `VITE_USE_MOCKS` unset) everything runs on mock data. The real NestJS API lives in `../api` and is used when `VITE_USE_MOCKS=false` — every screen except a few system placeholders (`ui/CLAUDE.md` §12) then reads and writes it. In demo mode:

- Data lives as in-memory arrays in `src/data/`.
- Every "API call" goes through a **service** in `src/services/` whose mock branch returns in-memory data after a fake delay.
- A single flag, `USE_MOCKS`, decides mock vs. real: `VITE_USE_MOCKS=false` plus `VITE_API_URL` switches every service to the NestJS API — the components don't change, because they call the services through query hooks.

Screens refresh each other through **TanStack Query invalidation** (mutation `onSuccess` handlers, and in real mode the realtime socket events). The early mock layer used browser events for this; only the demo-only `demo-org-id-change` event is left.

In demo mode there's also **no real login**: the "current role" is just a value in the browser, and there's a demo panel that lets you switch roles and organizations live. This is how you test the four different experiences without six accounts — flip the role and the whole app (sidebar, dashboard, permissions) rearranges. With `VITE_USE_MOCKS=false` you sign in with a seeded account instead and the role comes from the API (see the root `README.md`, "Real-auth mode").

---

## Multi-tenant, in one paragraph

Every customer org is its own **tenant**: its own subdomain, branding (logo, colors, tagline), user limit, and data scope. The app figures out "which tenant am I?" in order: the subdomain in the URL first, then the logged-in user's org, then a demo override, then a default. Branding flows from there, so the same code renders as "Vila Oana" or "Transylvania Hosts" depending on context. The rule of thumb: **never hard-code an org id and never read the browser storage directly** — always go through the provided hooks (`useAuth`, `useTenantBranding`, `useOrganizationLimits`). That's what keeps tenants isolated.

User limits are worth knowing: only a **System Admin** sets how many users an org can have. The org admin sees a usage bar and gets blocked from inviting past the cap.

---

## Where things live

```
src/
  routes/       → pages (file name = URL). Start here to find a screen.
  components/   → UI. `ui/` = shadcn primitives; the rest are ours (dashboards, shells, dialogs).
  services/     → the API layer (a mock branch + a real `apiClient` branch). One file per domain.
  hooks/queries/→ TanStack Query hooks. Components call THESE, not services directly.
  data/         → mock data + the helpers that mutate it.
  lib/          → cross-cutting stuff: auth, roles, permissions, i18n, theme, the API client.
  types/        → shared TypeScript interfaces.
  locales/      → en.json / ro.json (translations).
```

A good instinct when starting a task: find the **route** for the screen, see which **query hooks** it calls, follow those into the **service**, and you've traced the whole data path.

---

## A few golden rules

These are the ones that actually cause bugs or rework if ignored:

1. **Every user-visible string is a translation.** Never hard-code text — use `t("…")`, and add the key to **both** `en.json` and `ro.json`. Romanian isn't optional; a missing key breaks the RO experience.
2. **Go through the hooks, not around them.** Components use query hooks; those use services. Don't call a service straight from a component, and don't reach into `localStorage` yourself.
3. **Respect roles and the listing state machine.** Don't give a role an action it shouldn't have; don't skip the submission gate.
4. **Don't hand-edit generated files** — `src/routeTree.gen.ts` is regenerated automatically.
5. **No `any`, no upward relative imports.** Use real types and the `@/` alias (which points at `src/`).
6. **Keep the docs honest.** If you change infrastructure or architecture, update `README.md` (and the relevant part of `ui/CLAUDE.md`). Treat docs as part of the change.

---

## Running it locally

```bash
npm install
npm run dev      # start the dev server
npm run lint     # eslint
npm run format   # prettier
npm run build    # production build
```

Once it's up, use the **demo panel** to switch roles and orgs — that's the fastest way to see how the app behaves for each user type.

---

## Where to go next

- **`ui/CLAUDE.md`** — the full technical reference: exact routes, types, service methods, hooks, and the complete "don't do this" list. When this guide says "there's a rule," `ui/CLAUDE.md` has the specifics.
- **`README.md`** — project/infra overview.
- Best way to learn the app: log in as an **Agent**, build a listing through the 7-section checklist, submit it, then switch to a **Publishing Manager** and review it. That round trip is the product in a nutshell.

Welcome to the team — ask questions early, and lean on `ui/CLAUDE.md` when you need the exact detail.
