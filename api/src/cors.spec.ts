import { buildCorsOptions } from "./cors";

describe("buildCorsOptions", () => {
  it("reflects the request origin when CORS_ORIGINS is unset", () => {
    expect(buildCorsOptions(undefined)).toEqual({ origin: true, credentials: true });
  });

  it("splits and trims a comma-separated allowlist", () => {
    expect(buildCorsOptions("http://a, http://b")).toEqual({
      origin: ["http://a", "http://b"],
      credentials: true,
    });
  });

  it("always allows credentials", () => {
    expect(buildCorsOptions("http://localhost:8080").credentials).toBe(true);
    expect(buildCorsOptions(undefined).credentials).toBe(true);
  });
});
