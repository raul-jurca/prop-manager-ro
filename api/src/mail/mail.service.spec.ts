import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MailService } from "./mail.service";

const sendMock = jest.fn().mockResolvedValue({ data: { id: "email_1" }, error: null });

jest.mock("resend", () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: sendMock },
  })),
}));

function makeConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      const value = values[key];
      if (value === undefined) {
        throw new Error(`Missing config: ${key}`);
      }
      return value;
    },
  } as unknown as ConfigService;
}

describe("MailService", () => {
  beforeEach(() => {
    sendMock.mockClear();
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  });

  it("logs instead of sending outside production", async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: "test",
        RESEND_FROM_EMAIL: "StayManager <no-reply@staymanager.app>",
        RESEND_API_KEY: "re_test",
      }),
    );
    await service.sendPasswordReset("user@example.com", {
      resetUrl: "https://app.example.com/reset?token=abc",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends the password-reset email via Resend in production", async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: "production",
        RESEND_FROM_EMAIL: "StayManager <no-reply@staymanager.app>",
        RESEND_API_KEY: "re_live",
      }),
    );
    await service.sendPasswordReset("user@example.com", {
      resetUrl: "https://app.example.com/reset?token=abc",
    });
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "StayManager <no-reply@staymanager.app>",
        to: "user@example.com",
        subject: expect.any(String),
        html: expect.stringContaining("https://app.example.com/reset?token=abc"),
      }),
    );
  });

  it("sends an invite email carrying the org name and invite URL", async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: "production",
        RESEND_FROM_EMAIL: "from@x.ro",
        RESEND_API_KEY: "re_live",
      }),
    );
    await service.sendInvite("agent@example.com", {
      inviteUrl: "https://app.example.com/invite/1",
      organizationName: "Demo Rentals",
    });
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "agent@example.com",
        html: expect.stringContaining("Demo Rentals"),
      }),
    );
  });

  it("sends a listing-returned email carrying the reason", async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: "production",
        RESEND_FROM_EMAIL: "from@x.ro",
        RESEND_API_KEY: "re_live",
      }),
    );
    await service.sendListingReturned("agent@example.com", {
      listingTitle: "Sunny Loft",
      reason: "Missing photos",
    });
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({ html: expect.stringContaining("Missing photos") }),
    );
  });

  it("does not call Resend when NODE_ENV=production but no API key is configured", async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: "production",
        RESEND_FROM_EMAIL: "from@x.ro",
        RESEND_API_KEY: undefined,
      }),
    );
    await service.sendPasswordReset("user@example.com", {
      resetUrl: "https://app.example.com/reset",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });
});
