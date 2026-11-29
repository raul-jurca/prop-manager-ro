import {
  ArgumentsHost,
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { HttpExceptionFilter } from "./http-exception.filter";

interface Captured {
  status?: number;
  body?: unknown;
}

function makeHost(captured: Captured): ArgumentsHost {
  const res = {
    status(code: number) {
      captured.status = code;
      return this;
    },
    json(body: unknown) {
      captured.body = body;
      return this;
    },
  };
  return {
    switchToHttp: () => ({ getResponse: () => res }),
  } as unknown as ArgumentsHost;
}

function run(exception: unknown): Captured {
  const captured: Captured = {};
  new HttpExceptionFilter().catch(exception, makeHost(captured));
  return captured;
}

describe("HttpExceptionFilter", () => {
  it("passes a 503 with a machine code through as { statusCode, code, message }", () => {
    const out = run(
      new ServiceUnavailableException({
        code: "STORAGE_NOT_CONFIGURED",
        message: "File storage is not configured on this server.",
      }),
    );
    expect(out.status).toBe(503);
    expect(out.body).toEqual({
      statusCode: 503,
      code: "STORAGE_NOT_CONFIGURED",
      message: "File storage is not configured on this server.",
    });
  });

  it("returns the raw SESSION_TERMINATED body", () => {
    expect(run(new UnauthorizedException("SESSION_TERMINATED"))).toEqual({
      status: 401,
      body: { message: "SESSION_TERMINATED" },
    });
  });

  it("maps class-validator messages to VALIDATION_ERROR field errors", () => {
    const out = run(new BadRequestException(["name must be a string"]));
    expect(out.status).toBe(400);
    expect(out.body).toEqual({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "name must be a string",
      errors: [{ field: "", message: "name must be a string" }],
    });
  });

  it("answers 500 INTERNAL_ERROR for a non-HTTP error", () => {
    expect(run(new Error("boom"))).toEqual({
      status: 500,
      body: { statusCode: 500, code: "INTERNAL_ERROR", message: "Internal server error" },
    });
  });
});
