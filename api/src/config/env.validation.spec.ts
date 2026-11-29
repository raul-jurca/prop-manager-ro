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
});
