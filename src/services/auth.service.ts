import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";

export interface AuthSession {
  token: string;
  expiresAt: string;
}

export const authService = {
  async login(email: string, _password: string): Promise<AuthSession> {
    if (USE_MOCKS) {
      await delay(400);
      const token = `mock_${btoa(email)}_${Date.now()}`;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("auth-token", token);
      }
      return {
        token,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
    }
    return apiClient.post<AuthSession>("/auth/login", { email, password: _password });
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
