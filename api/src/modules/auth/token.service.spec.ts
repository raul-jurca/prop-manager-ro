import { ConfigService } from "@nestjs/config";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { TokenService } from "./token.service";

const CONFIG: Record<string, string> = {
  JWT_ACCESS_SECRET: "access-secret-".padEnd(64, "a"),
  JWT_REFRESH_SECRET: "refresh-secret-".padEnd(64, "b"),
  JWT_ACCESS_EXPIRES: "15m",
  JWT_REFRESH_EXPIRES: "7d",
};

describe("TokenService password-reset tokens", () => {
  let service: TokenService;
  let jwt: JwtService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      providers: [
        TokenService,
        { provide: ConfigService, useValue: { getOrThrow: (k: string) => CONFIG[k] } },
      ],
    }).compile();
    service = moduleRef.get(TokenService);
    jwt = moduleRef.get(JwtService);
  });

  it("signs a password-reset token with a 1-hour expiry and the contract payload shape", async () => {
    const { token, expiresAt } = await service.signPasswordReset({ sub: "u1", jti: "reset-1" });
    const decoded = jwt.decode(token);
    expect(decoded.sub).toBe("u1");
    expect(decoded.jti).toBe("reset-1");
    expect(decoded.type).toBe("password-reset");
    expect(expiresAt.getTime()).toBe(decoded.exp * 1000);
    expect(decoded.exp - decoded.iat).toBe(60 * 60);
  });

  it("honours a custom lifetime (7-day invitations) and still verifies", async () => {
    const { token } = await service.signPasswordReset({ sub: "u1", jti: "invite-1" }, "7d");
    const decoded = jwt.decode(token);
    expect(decoded.exp - decoded.iat).toBe(7 * 24 * 60 * 60);
    await expect(service.verifyPasswordReset(token)).resolves.toMatchObject({ jti: "invite-1" });
  });

  it("round-trips a valid token and rejects a tampered one", async () => {
    const { token } = await service.signPasswordReset({ sub: "u1", jti: "reset-1" });
    const payload = await service.verifyPasswordReset(token);
    expect(payload.sub).toBe("u1");
    expect(payload.jti).toBe("reset-1");
    await expect(service.verifyPasswordReset(token + "x")).rejects.toBeDefined();
  });
});
