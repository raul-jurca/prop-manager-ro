import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { buildCorsOptions } from "./cors";

async function bootstrap(): Promise<void> {
  // rawBody: OTA webhooks verify an HMAC over the exact request bytes (`req.rawBody`).
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const config = app.get(ConfigService);

  // Parse cookies (refresh token travels as an httpOnly cookie).
  app.use(cookieParser());

  // Every endpoint is served under /api (see BACKEND_CLAUDE.md §1).
  app.setGlobalPrefix("api");

  // Reject unknown fields on every DTO (BACKEND_CLAUDE.md §12).
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS allowlist from CORS_ORIGINS (comma-separated). Falls back to reflecting
  // the request origin in development when the variable is unset.
  app.enableCors(buildCorsOptions(config.get<string>("CORS_ORIGINS")));

  const port = config.get<number>("PORT") ?? 3000;
  await app.listen(port);
}

void bootstrap();
