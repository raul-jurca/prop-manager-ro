import { BadRequestException, Injectable } from "@nestjs/common";
import { COMMON_PASSWORDS } from "./common-passwords.blocklist";

export interface PasswordPolicyViolation {
  rule:
    | "MIN_LENGTH"
    | "UPPERCASE"
    | "LOWERCASE"
    | "DIGIT"
    | "SPECIAL_CHAR"
    | "REPEATED_CHARS"
    | "BREACHED";
  message: string;
}

const MIN_LENGTH = 10;
// Verbatim from api/CLAUDE.md §5.
const SPECIAL_CHARS = `!@#$%^&*()_+-=[]{};':"\\|,.<>/?`;
const REPEATED_CHARS_REGEX = /(.)\1{3,}/;

@Injectable()
export class PasswordPolicyService {
  validate(password: string): PasswordPolicyViolation[] {
    const violations: PasswordPolicyViolation[] = [];

    if (password.length < MIN_LENGTH) {
      violations.push({
        rule: "MIN_LENGTH",
        message: `Password must be at least ${MIN_LENGTH} characters long.`,
      });
    }
    if (!/[A-Z]/.test(password)) {
      violations.push({
        rule: "UPPERCASE",
        message: "Password must contain at least one uppercase letter.",
      });
    }
    if (!/[a-z]/.test(password)) {
      violations.push({
        rule: "LOWERCASE",
        message: "Password must contain at least one lowercase letter.",
      });
    }
    if (!/[0-9]/.test(password)) {
      violations.push({ rule: "DIGIT", message: "Password must contain at least one digit." });
    }
    if (![...password].some((char) => SPECIAL_CHARS.includes(char))) {
      violations.push({
        rule: "SPECIAL_CHAR",
        message: `Password must contain at least one special character (${SPECIAL_CHARS}).`,
      });
    }
    if (REPEATED_CHARS_REGEX.test(password)) {
      violations.push({
        rule: "REPEATED_CHARS",
        message: "Password must not contain 4 or more consecutive identical characters.",
      });
    }
    if (COMMON_PASSWORDS.has(password.toLowerCase())) {
      violations.push({
        rule: "BREACHED",
        message: "This password is too common. Please choose a different password.",
      });
    }

    return violations;
  }

  /** Throws a 400 VALIDATION_ERROR (Section 9 envelope) if the password violates any rule. */
  assert(password: string, field = "password"): void {
    const violations = this.validate(password);
    if (violations.length === 0) {
      return;
    }
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "Password does not meet strength requirements.",
      errors: violations.map((v) => ({ field, message: v.message })),
    });
  }
}
