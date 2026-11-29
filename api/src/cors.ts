import { CorsOptions } from "@nestjs/common/interfaces/external/cors-options.interface";

/**
 * CORS allowlist from CORS_ORIGINS (comma-separated). When unset, the request
 * origin is reflected (development). Credentials are always allowed so the
 * browser sends the httpOnly `refresh_token` cookie.
 */
export function buildCorsOptions(corsOrigins: string | undefined): CorsOptions {
  return {
    origin: corsOrigins ? corsOrigins.split(",").map((origin) => origin.trim()) : true,
    credentials: true,
  };
}
