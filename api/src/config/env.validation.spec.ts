import { validateEnv } from "./env.validation";

const BASE = {
  DATABASE_URL: "postgresql://pms:pass@127.0.0.1:7001/pms?schema=public",
  JWT_ACCESS_SECRET: "a".repeat(64),
  JWT_REFRESH_SECRET: "b".repeat(64),
  JWT_ACCESS_EXPIRES: "15m",
  JWT_REFRESH_EXPIRES: "7d",
  PORT: "7003",
  NODE_ENV: "development",
  CORS_ORIGINS: "http://localhost:8080",
  FRONTEND_URL: "http://localhost:8080",
  REDIS_URL: "redis://127.0.0.1:7002",
};

describe("validateEnv", () => {
  it("accepts a complete valid env", () => {
    const env = validateEnv(BASE);
    expect(env.PORT).toBe(7003);
    expect(env.NODE_ENV).toBe("development");
  });

  it("throws when a required var is missing", () => {
    const { JWT_ACCESS_SECRET, ...rest } = BASE;
    expect(() => validateEnv(rest)).toThrow();
  });

  it("throws when NODE_ENV is not one of the allowed values", () => {
    expect(() => validateEnv({ ...BASE, NODE_ENV: "staging" })).toThrow();
  });

  it("throws when REDIS_URL is missing", () => {
    const { REDIS_URL, ...rest } = BASE;
    expect(() => validateEnv(rest)).toThrow();
  });

  describe("OTA adapter vars", () => {
    it("boots with every OTA_* var unset or empty", () => {
      expect(() => validateEnv(BASE)).not.toThrow();
      expect(() =>
        validateEnv({
          ...BASE,
          OTA_ADAPTER: "",
          OTA_SANDBOX_WEBHOOK_SECRET: "",
          OTA_SANDBOX_FAIL_PLATFORMS: "",
          OTA_SANDBOX_LATENCY_MS: "",
        }),
      ).not.toThrow();
    });

    it("accepts a valid sandbox configuration", () => {
      const env = validateEnv({
        ...BASE,
        OTA_ADAPTER: "sandbox",
        OTA_SANDBOX_WEBHOOK_SECRET: "sandbox-dev-secret-change-me",
        OTA_SANDBOX_FAIL_PLATFORMS: "VRBO, Airbnb",
        OTA_SANDBOX_LATENCY_MS: "250",
      });
      expect(env.OTA_SANDBOX_LATENCY_MS).toBe(250);
    });

    it("throws for an OTA_ADAPTER other than sandbox", () => {
      expect(() => validateEnv({ ...BASE, OTA_ADAPTER: "live" })).toThrow(/OTA_ADAPTER/);
    });

    it("throws for a webhook secret shorter than 16 chars", () => {
      expect(() => validateEnv({ ...BASE, OTA_SANDBOX_WEBHOOK_SECRET: "short" })).toThrow(
        /OTA_SANDBOX_WEBHOOK_SECRET/,
      );
    });

    it("throws for an unknown platform in the fail list", () => {
      expect(() => validateEnv({ ...BASE, OTA_SANDBOX_FAIL_PLATFORMS: "Booking,Trivago" })).toThrow(
        /OTA_SANDBOX_FAIL_PLATFORMS/,
      );
    });

    it.each(["-1", "10001", "abc", "1.5"])("throws for OTA_SANDBOX_LATENCY_MS=%s", (value) => {
      expect(() => validateEnv({ ...BASE, OTA_SANDBOX_LATENCY_MS: value })).toThrow(
        /OTA_SANDBOX_LATENCY_MS/,
      );
    });
  });
});
