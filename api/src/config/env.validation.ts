import { plainToInstance } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsString,
  Max,
  Min,
  MinLength,
  Validate,
  ValidateIf,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  validateSync,
} from "class-validator";
import { isOtaPlatform, splitPlatformList } from "../modules/ota/adapters/ota-platform-list";

/** Optional env var: an unset or empty value skips its other validators. */
const IfSet = () =>
  ValidateIf((_env, value) => value !== undefined && value !== null && value !== "");

@ValidatorConstraint({ name: "otaPlatformList" })
class OtaPlatformListConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === "string" && splitPlatformList(value).every(isOtaPlatform);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a comma-separated list of OtaPlatform values (Booking, Airbnb, VRBO, Expedia)`;
  }
}

export class EnvVars {
  @IsString()
  @MinLength(1)
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(32)
  JWT_REFRESH_SECRET!: string;

  @IsString()
  JWT_ACCESS_EXPIRES!: string;

  @IsString()
  JWT_REFRESH_EXPIRES!: string;

  @IsInt()
  PORT!: number;

  @IsIn(["development", "production", "test"])
  NODE_ENV!: string;

  @IsString()
  CORS_ORIGINS!: string;

  @IsString()
  FRONTEND_URL!: string;

  @IsString()
  @MinLength(1)
  REDIS_URL!: string;

  // ── OTA channel adapters (all optional; api/CLAUDE.md §3 OTA + §11) ──

  /**
   * Adapter set the OTA module builds. Only "sandbox" exists today. When a real connector lands,
   * add "live" here and its branch in `buildOtaAdapters` (ota-adapters.provider.ts).
   */
  @IfSet()
  @IsIn(["sandbox"])
  OTA_ADAPTER?: string;

  /** HMAC secret of sandbox webhooks; unset / empty disables them (503). */
  @IfSet()
  @IsString()
  @MinLength(16)
  OTA_SANDBOX_WEBHOOK_SECRET?: string;

  /** Comma-separated OtaPlatform values whose sandbox push fails (retryable). */
  @IfSet()
  @Validate(OtaPlatformListConstraint)
  OTA_SANDBOX_FAIL_PLATFORMS?: string;

  /** Simulated latency of a sandbox push, 0..10000 ms. */
  @IfSet()
  @IsInt()
  @Min(0)
  @Max(10_000)
  OTA_SANDBOX_LATENCY_MS?: number;
}

export function validateEnv(config: Record<string, unknown>): EnvVars {
  const validated = plainToInstance(EnvVars, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    throw new Error(`Invalid environment variables:\n${errors.toString()}`);
  }
  return validated;
}
