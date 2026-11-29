import { AuthController } from "./auth.controller";

describe("AuthController password reset endpoints", () => {
  const auth = {
    requestPasswordReset: jest.fn(),
    confirmPasswordReset: jest.fn(),
    me: jest.fn(),
  };
  const controller = new AuthController(auth as never);

  beforeEach(() => jest.clearAllMocks());

  it("delegates POST /auth/reset-password to AuthService.requestPasswordReset", async () => {
    await controller.resetPassword({ email: "a@b.ro" });
    expect(auth.requestPasswordReset).toHaveBeenCalledWith({ email: "a@b.ro" });
  });

  it("delegates POST /auth/reset-password/confirm to AuthService.confirmPasswordReset", async () => {
    await controller.confirmResetPassword({ token: "t", newPassword: "Str0ng!Pass" });
    expect(auth.confirmPasswordReset).toHaveBeenCalledWith({
      token: "t",
      newPassword: "Str0ng!Pass",
    });
  });

  it("delegates GET /auth/me to AuthService.me with the @CurrentUser payload", async () => {
    const payload = {
      sub: "u1",
      email: "a@b.ro",
      role: "OWNER" as const,
      organization_id: "org-1",
      sid: "s1",
      type: "access" as const,
      iat: 0,
      exp: 0,
    };
    const response = { user: { id: "u1" }, organization: null };
    auth.me.mockResolvedValue(response);

    await expect(controller.me(payload)).resolves.toBe(response);
    expect(auth.me).toHaveBeenCalledWith(payload);
  });
});
