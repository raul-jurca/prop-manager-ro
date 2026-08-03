import { AuthController } from "./auth.controller";

describe("AuthController password reset endpoints", () => {
  const auth = {
    requestPasswordReset: jest.fn(),
    confirmPasswordReset: jest.fn(),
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
});
