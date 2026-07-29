import { plainToInstance } from "class-transformer";
import { IsIn, IsInt, IsString, MinLength, validateSync } from "class-validator";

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
