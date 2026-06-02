## Goal

Add active-session conflict handling to login (mocked 409 for `demo.conflict@viloana.ro`), plus a global "session terminated" overlay for User A.

## Changes

### 1. `src/services/auth.service.ts`
- Add types: `ActiveSessionInfo`, `ActiveSessionConflict { code: 'ACTIVE_SESSION_EXISTS'; confirmToken; existingSession }`, `LoginResult = AuthSession | ActiveSessionConflict`.
- Update `login()` mock: when `email === 'demo.conflict@viloana.ro'`, return the `MOCK_409_RESPONSE` (no token set).
- Add `confirmSessionOverride(confirmToken: string)` — mock writes token, emits session-terminated event for the "other" session, returns `AuthSession`. Real path: `POST /auth/confirm-session-override`.

### 2. `src/lib/session-events.ts` (new)
- Lightweight pub/sub (module-level `Set<() => void>`): `emitSessionTerminated()`, `onSessionTerminated(cb)` returning unsubscribe.
- Used by both auth service and AppShell. (Context not needed since it's a singleton bus; simpler and SSR-safe.)

### 3. `src/lib/time-ago.ts` (new)
- `formatTimeAgo(iso: string, t)` → "just now" / "X minutes ago" / "X hours ago" / "X days ago", localized via i18next keys.

### 4. `src/components/auth/active-session-dialog.tsx` (new)
- Shadcn `Dialog`, non-dismissible (`onInteractOutside` + `onEscapeKeyDown` prevented, no close X).
- Props: `open`, `session: ActiveSessionInfo`, `onCancel`, `onConfirm`, `confirming`.
- Layout per spec: amber `AlertTriangle` title, info card with `Monitor`/`MapPin`/`Clock`/`LogIn` rows using `formatTimeAgo`, warning body, two full-width buttons side by side ("Cancel" outline, "Continue & Sign Out Other Session" indigo with spinner).
- Backdrop blur via Dialog overlay (the Dialog overlay already covers the page; add `backdrop-blur-sm` class).

### 5. `src/components/auth/session-terminated-overlay.tsx` (new)
- Fixed full-screen `z-50 bg-black/60 backdrop-blur-sm`, centered card.
- Lock icon, title, body, warning, two buttons: "Sign In Again" → `/login`, "Change Password" → `/reset-password`. Both clear auth state (`localStorage.removeItem('auth-token')`, `setRole(null)` via `useAuth`, set `pms.signedOut`).
- Not dismissible.

### 6. `src/components/layout/app-shell.tsx`
- Mount `<SessionTerminatedOverlay />` listening via `onSessionTerminated` (useEffect subscribe). Shows when triggered.

### 7. `src/routes/login.tsx`
- Replace mock `onSubmit` with real call to `authService.login(email, password)`.
- If result `code === 'ACTIVE_SESSION_EXISTS'`: store `activeSessionData` + `confirmToken`, show `ActiveSessionDialog`, blur form (wrap form in a div with conditional `blur-sm pointer-events-none`).
- On Cancel: close dialog, clear conflict state, keep email in form, show 4s auto-dismissing info banner ("loginCancelled", `text-blue-600`).
- On Confirm: call `authService.confirmSessionOverride(confirmToken)`, on success run existing role/redirect logic (default OWNER for mock), on error close dialog and show error alert.
- Keep existing dev role buttons untouched.

### 8. `src/components/system/demo-config-panel.tsx`
- Add a button "Simulate session terminated" → calls `emitSessionTerminated()` from `session-events`.

### 9. Translations
- Add the listed keys under `auth` namespace to `src/locales/en.json` and `src/locales/ro.json`, plus time-ago helper keys (`justNow`, `minutesAgo`, `hoursAgo`, `daysAgo`) for both languages.

## Out of scope
- Real backend wiring (the 409 path remains mock-only; real endpoint stubbed).
- Cross-tab BroadcastChannel sync (single-tab demo via Demo Config trigger is sufficient per spec).
- Changing the role chosen on successful login (keeps current OWNER default for the form path).