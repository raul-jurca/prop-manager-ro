import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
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
  const corsOrigins = config.get<string>("CORS_ORIGINS");
  app.enableCors({
    origin: corsOrigins ? corsOrigins.split(",").map((origin) => origin.trim()) : true,
    credentials: true,
  });

  const port = config.get<number>("PORT") ?? 3000;
  await app.listen(port);
}

void bootstrap();
