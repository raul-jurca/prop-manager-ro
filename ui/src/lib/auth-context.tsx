import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Role } from "@/lib/roles";
import { getOrganization, getUserByRole, type Organization, type User } from "@/data/mockData";
import { readStoredRole, ROLE_STORAGE_KEY } from "@/lib/demo-role";
import { USE_MOCKS } from "@/lib/use-mocks";
import {
  clearAuthToken,
  clearSignedOut,
  getAuthToken,
  isSignedOut,
  markSignedOut,
} from "@/lib/auth-token";
import { decideBootstrap } from "@/lib/auth-routing";
import { onSessionTerminated, onUnauthenticated } from "@/lib/session-events";
import { ApiError } from "@/lib/api-client";
import { authService } from "@/services/auth.service";

/** `error`: the session could not be verified (network / 5xx) — not the same as signed out. */
export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";

/** Raw auth state — nullable user/role. Use via `useAuthSession()` in code that runs before login. */
export interface AuthSessionValue {
  status: AuthStatus;
  currentUser: User | null;
  organization: Organization | undefined;
  role: Role | null;
  /** True when an authenticated session was lost (expired / refresh failed), not on a first visit. */
  sessionLost: boolean;
  /** Demo mode only — a no-op when `VITE_USE_MOCKS=false`. */
  setRole: (r: Role) => void;
  isLoading: boolean;
  impersonatedOrg: { id: string; name: string } | null;
  startImpersonation: (org: { id: string; name: string }) => void;
  stopImpersonation: () => void;
  /** Re-fetches `/auth/me` (real mode); resolves to the user, or null when there is no session. */
  refreshSession: () => Promise<User | null>;
  /** Ends the session on the API (real mode) and clears local state. */
  logout: () => Promise<void>;
  /** Clears local state only — for a session the server already ended. */
  clearSession: () => void;
}

/** Authenticated view — `currentUser` and `role` are guaranteed. Use via `useAuth()`. */
export interface AuthContextValue extends Omit<AuthSessionValue, "currentUser" | "role"> {
  currentUser: User;
  role: Role;
}

interface RealSession {
  status: AuthStatus;
  user: User | null;
  organization: Organization | undefined;
  sessionLost: boolean;
}

const LOADING_SESSION: RealSession = {
  status: "loading",
  user: null,
  organization: undefined,
  sessionLost: false,
};

const signedOutSession = (sessionLost: boolean): RealSession => ({
  status: "unauthenticated",
  user: null,
  organization: undefined,
  sessionLost,
});

const UNVERIFIED_SESSION: RealSession = { ...LOADING_SESSION, status: "error" };

/** 401/423 mean "no usable session"; anything else (network, 5xx) is a transient failure. */
const isAuthFailure = (err: unknown): boolean =>
  err instanceof ApiError && (err.status === 401 || err.status === 423);

const AuthContext = createContext<AuthSessionValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // Demo mode state.
  const [role, setRoleState] = useState<Role>(() => readStoredRole());
  const [isLoading, setIsLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Real mode state. Starts "loading" on server and client alike (no hydration mismatch).
  const [session, setSession] = useState<RealSession>(LOADING_SESSION);
  // Bumped on every session change so a stale async result cannot overwrite a newer one.
  const generationRef = useRef(0);
  // True while logout() runs, so a failed refresh inside it is not reported as an expired session.
  const loggingOutRef = useRef(false);

  const [impersonatedOrg, setImpersonatedOrg] = useState<{ id: string; name: string } | null>(null);

  /** @param lost the session ended involuntarily (flagged only if it was authenticated). */
  const resetLocal = useCallback(
    (lost: boolean) => {
      generationRef.current += 1;
      clearAuthToken();
      markSignedOut();
      setImpersonatedOrg(null);
      queryClient.clear();
      if (USE_MOCKS) {
        setRoleState("OWNER");
        try {
          window.localStorage.removeItem(ROLE_STORAGE_KEY);
        } catch {
          // ignore storage removal errors
        }
      } else {
        setSession((prev) => signedOutSession(lost && prev.status === "authenticated"));
      }
    },
    [queryClient],
  );

  const loadMe = useCallback(async (): Promise<User | null> => {
    const generation = ++generationRef.current;
    try {
      const me = await authService.me();
      if (generation !== generationRef.current) return null;
      clearSignedOut();
      setSession({
        status: "authenticated",
        user: me.user,
        organization: me.organization ?? undefined,
        sessionLost: false,
      });
      return me.user;
    } catch (err) {
      if (generation === generationRef.current) {
        setSession(isAuthFailure(err) ? signedOutSession(false) : UNVERIFIED_SESSION);
      }
      return null;
    }
  }, []);

  // Demo mode: re-sync from localStorage after hydration (SSR serves the default role).
  // Real mode: restore the session from the stored token or the refresh cookie.
  useEffect(() => {
    if (USE_MOCKS) {
      const stored = readStoredRole();
      setRoleState((current) => (stored !== current ? stored : current));
      return;
    }
    const action = decideBootstrap({ hasToken: getAuthToken() !== null, signedOut: isSignedOut() });
    if (action === "unauthenticated") {
      setSession(signedOutSession(false));
      return;
    }
    void (async () => {
      if (action === "refresh-then-fetch-me") {
        const generation = generationRef.current;
        try {
          await authService.refreshToken();
        } catch {
          if (generation === generationRef.current) setSession(signedOutSession(false));
          return;
        }
      }
      await loadMe();
    })();
  }, [loadMe]);

  // Real mode: a failed token refresh anywhere in the app ends the session.
  useEffect(() => {
    if (USE_MOCKS) return;
    const offUnauthenticated = onUnauthenticated(() => resetLocal(!loggingOutRef.current));
    // The overlay owns the UI for a terminated session; remember it right away so a
    // reload does not replay the dead refresh cookie (the API treats that as theft).
    const offTerminated = onSessionTerminated(markSignedOut);
    return () => {
      offUnauthenticated();
      offTerminated();
    };
  }, [resetLocal]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const setRole = useCallback(
    (r: Role) => {
      if (!USE_MOCKS || r === role) return;
      setRoleState(r);
      try {
        window.localStorage.setItem(ROLE_STORAGE_KEY, r);
      } catch {
        // ignore storage write errors
      }
      setIsLoading(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setIsLoading(false), 800);
    },
    [role],
  );

  const refreshSession = useCallback(
    async (): Promise<User | null> => (USE_MOCKS ? getUserByRole(readStoredRole()) : loadMe()),
    [loadMe],
  );

  const logout = useCallback(async () => {
    loggingOutRef.current = true;
    try {
      await authService.logout();
    } finally {
      loggingOutRef.current = false;
      resetLocal(false);
    }
  }, [resetLocal]);

  const clearSession = useCallback(() => resetLocal(false), [resetLocal]);

  const value = useMemo<AuthSessionValue>(() => {
    const shared = {
      setRole,
      isLoading,
      impersonatedOrg,
      startImpersonation: (org: { id: string; name: string }) => setImpersonatedOrg(org),
      stopImpersonation: () => setImpersonatedOrg(null),
      refreshSession,
      logout,
      clearSession,
    };
    if (USE_MOCKS) {
      const currentUser = getUserByRole(role);
      return {
        ...shared,
        status: "authenticated",
        currentUser,
        organization: getOrganization(currentUser.organization_id),
        role,
        sessionLost: false,
      };
    }
    return {
      ...shared,
      status: session.status,
      currentUser: session.user,
      organization: session.organization,
      role: session.user?.role ?? null,
      sessionLost: session.sessionLost,
    };
  }, [role, session, isLoading, impersonatedOrg, setRole, refreshSession, logout, clearSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Raw auth state (nullable user/role). Safe before login: login page, branding, overlays. */
export function useAuthSession(): AuthSessionValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthSession must be used inside AuthProvider");
  return ctx;
}

/** Authenticated view. Only valid inside `<AuthGate>` (the authenticated shell). */
export function useAuth(): AuthContextValue {
  const ctx = useAuthSession();
  const { currentUser, role } = ctx;
  if (!currentUser || !role) {
    throw new Error(
      "useAuth() requires an authenticated session — render inside <AuthGate> or use useAuthSession()",
    );
  }
  return { ...ctx, currentUser, role };
}

// Backwards-compatible alias for components that only need the role.
export function useRole() {
  const { role, setRole, isLoading } = useAuth();
  return { role, setRole, isLoading };
}
