import { BadRequestException } from "@nestjs/common";
import { PasswordPolicyService } from "./password-policy.service";

describe("PasswordPolicyService", () => {
  const service = new PasswordPolicyService();

  it("accepts a password that satisfies every rule", () => {
    expect(service.validate("Str0ng!Pass")).toEqual([]);
  });

  it("rejects passwords shorter than 10 characters", () => {
    const violations = service.validate("Sh0rt!Pw");
    expect(violations.map((v) => v.rule)).toContain("MIN_LENGTH");
  });

  it("rejects passwords without an uppercase letter", () => {
    const violations = service.validate("str0ng!pass");
    expect(violations.map((v) => v.rule)).toContain("UPPERCASE");
  });

  it("rejects passwords without a lowercase letter", () => {
    const violations = service.validate("STR0NG!PASS");
    expect(violations.map((v) => v.rule)).toContain("LOWERCASE");
  });

  it("rejects passwords without a digit", () => {
    const violations = service.validate("Strong!Pass");
    expect(violations.map((v) => v.rule)).toContain("DIGIT");
  });

  it("rejects passwords without a special character from the allowed set", () => {
    const violations = service.validate("Strong123Pass");
    expect(violations.map((v) => v.rule)).toContain("SPECIAL_CHAR");
  });

  it("rejects passwords with 4 or more consecutive identical characters", () => {
    const violations = service.validate("Paaaa1234!");
    expect(violations.map((v) => v.rule)).toContain("REPEATED_CHARS");
  });

  it("allows 3 consecutive identical characters", () => {
    const violations = service.validate("Paaa1234!Z");
    expect(violations.map((v) => v.rule)).not.toContain("REPEATED_CHARS");
  });

  it("rejects passwords found in the breach blocklist, case-insensitively", () => {
    expect(service.validate("password123").map((v) => v.rule)).toContain("BREACHED");
    expect(service.validate("PASSWORD123").map((v) => v.rule)).toContain("BREACHED");
  });

  it("assert() throws a 400 VALIDATION_ERROR carrying the specific rule messages", () => {
    expect(() => service.assert("weak", "newPassword")).toThrow(BadRequestException);
    try {
      service.assert("weak", "newPassword");
      fail("expected assert() to throw");
    } catch (err) {
      const response = (err as BadRequestException).getResponse() as {
        code: string;
        message: string;
        errors: { field: string; message: string }[];
      };
      expect(response.code).toBe("VALIDATION_ERROR");
      expect(response.errors.length).toBeGreaterThan(0);
      expect(response.errors.every((e) => e.field === "newPassword")).toBe(true);
    }
  });

  it("assert() does not throw for a compliant password", () => {
    expect(() => service.assert("Str0ng!Pass")).not.toThrow();
  });
});
