import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { emitSessionTerminated } from "@/lib/session-events";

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

export function isActiveSessionConflict(
  result: LoginResult,
): result is ActiveSessionConflict {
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
      if (typeof window !== "undefined") {
        window.localStorage.setItem("auth-token", token);
      }
      return {
        token,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }
    return apiClient.post<LoginResult>("/auth/login", {
      email,
      password: _password,
    });
  },

  async confirmSessionOverride(confirmToken: string): Promise<AuthSession> {
    if (USE_MOCKS) {
      await delay(400);
      const token = `mock_override_${confirmToken}_${Date.now()}`;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("auth-token", token);
      }
      // Notify the "other" session listeners that they were terminated.
      emitSessionTerminated();
      return {
        token,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }
    return apiClient.post<AuthSession>("/auth/confirm-session-override", {
      confirmToken,
    });
  },

  async logout(): Promise<void> {
    if (USE_MOCKS) {
      await delay(150);
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("auth-token");
      }
      return;
    }
    return apiClient.post<void>("/auth/logout", {});
  },

  async resetPassword(email: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(300);
      return;
    }
    return apiClient.post<void>("/auth/reset-password", { email });
  },

  async refreshToken(): Promise<AuthSession> {
    if (USE_MOCKS) {
      await delay(150);
      return {
        token:
          (typeof window !== "undefined" &&
            window.localStorage.getItem("auth-token")) ||
          `mock_refresh_${Date.now()}`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }
    return apiClient.post<AuthSession>("/auth/refresh", {});
  },
};
