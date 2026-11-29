import { USE_MOCKS } from "@/lib/use-mocks";
import { ApiError, apiClient, refreshAccessToken } from "@/lib/api-client";
import { clearAuthToken, getAuthToken, setAuthToken } from "@/lib/auth-token";
import { delay } from "@/lib/delay";
import { readStoredRole } from "@/lib/demo-role";
import { emitSessionTerminated } from "@/lib/session-events";
import { getOrganization, getUserByRole, type Organization, type User } from "@/data/mockData";

export interface AuthSession {
  token: string;
  expiresAt: string;
}

export interface ActiveSessionInfo {
  device: string;
  location: string;
  lastActivity: string;
  loginAt: string;
}

export interface ActiveSessionConflict {
  code: "ACTIVE_SESSION_EXISTS";
  confirmToken: string;
  existingSession: ActiveSessionInfo;
}

export type LoginResult = AuthSession | ActiveSessionConflict;

/** `GET /auth/me` — the signed-in user and their organization (null for sysadmins). */
export interface AuthMe {
  user: User;
  organization: Organization | null;
}

export function isActiveSessionConflict(result: LoginResult): result is ActiveSessionConflict {
  return (result as ActiveSessionConflict).code === "ACTIVE_SESSION_EXISTS";
}

const CONFLICT_EMAIL = "demo.conflict@viloana.ro";

export const authService = {
  async login(email: string, _password: string): Promise<LoginResult> {
    if (USE_MOCKS) {
      await delay(400);
      if (email.trim().toLowerCase() === CONFLICT_EMAIL) {
        return {
          code: "ACTIVE_SESSION_EXISTS",
          confirmToken: "mock-confirm-token-xyz",
          existingSession: {
            device: "Chrome on Windows · Desktop",
            location: "Bucharest, Romania",
            lastActivity: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
            loginAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          },
        };
      }
      const token = `mock_${btoa(email)}_${Date.now()}`;
      setAuthToken(token);
      return {
        token,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }
    try {
      const session = await apiClient.post<AuthSession>("/auth/login", {
        email,
        password: _password,
      });
      setAuthToken(session.token);
      return session;
    } catch (err) {
      // The 409 body is the conflict itself — surface it as a result, not an error.
      if (err instanceof ApiError && err.status === 409 && err.code === "ACTIVE_SESSION_EXISTS") {
        return err.body as ActiveSessionConflict;
      }
      throw err;
    }
  },

  async confirmSessionOverride(confirmToken: string): Promise<AuthSession> {
    if (USE_MOCKS) {
      await delay(400);
      const token = `mock_override_${confirmToken}_${Date.now()}`;
      setAuthToken(token);
      // Notify the "other" session listeners that they were terminated.
      emitSessionTerminated();
      return {
        token,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }
    const session = await apiClient.post<AuthSession>("/auth/confirm-session-override", {
      confirmToken,
    });
    setAuthToken(session.token);
    return session;
  },

  async logout(): Promise<void> {
    if (USE_MOCKS) {
      await delay(150);
      clearAuthToken();
      return;
    }
    const sentToken = getAuthToken();
    try {
      await apiClient.post<void>("/auth/logout", {});
    } catch (err) {
      // `/auth/logout` is excluded from the auto-refresh; with an expired access
      // token refresh once so the server session (and refresh cookie) really end.
      if (
        err instanceof ApiError &&
        err.code === "UNAUTHENTICATED" &&
        (await refreshAccessToken(sentToken, false))
      ) {
        await apiClient.post<void>("/auth/logout", {}).catch(() => undefined);
      }
      // Any other failure is swallowed: logging out always succeeds locally.
    } finally {
      clearAuthToken();
    }
  },

  async resetPassword(email: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(300);
      return;
    }
    return apiClient.post<void>("/auth/reset-password", { email });
  },

  /** Real mode resolves to the new access token only (shares the api-client single-flight refresh). */
  async refreshToken(): Promise<{ token: string; expiresAt?: string }> {
    if (USE_MOCKS) {
      await delay(150);
      return {
        token: getAuthToken() || `mock_refresh_${Date.now()}`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }
    // Same single-flight / cross-tab-locked refresh as the api-client 401 path,
    // so a manual refresh never races an automatic one with the same cookie.
    // Used to restore a session on page load: a cookie whose session already ended
    // just means "signed out", so it never raises the terminated overlay.
    const token = await refreshAccessToken(getAuthToken(), false);
    if (!token) throw new ApiError(401, "Refresh failed", { code: "UNAUTHENTICATED" });
    return { token };
  },

  async me(): Promise<AuthMe> {
    if (USE_MOCKS) {
      await delay(150);
      const user = getUserByRole(readStoredRole());
      return { user, organization: getOrganization(user.organization_id) ?? null };
    }
    return apiClient.get<AuthMe>("/auth/me");
  },
};
