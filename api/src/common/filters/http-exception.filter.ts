import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { Response } from "express";

const CODE_BY_STATUS: Record<number, string> = {
  400: "VALIDATION_ERROR",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "CHECKLIST_INCOMPLETE",
};

interface FieldError {
  field: string;
  message: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    const status: HttpStatus =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload = exception instanceof HttpException ? exception.getResponse() : null;

    // Raw pass-through: session-terminated (message matched verbatim by the frontend).
    const rawMessage = this.extractMessage(payload);
    if (status === HttpStatus.UNAUTHORIZED && rawMessage === "SESSION_TERMINATED") {
      res.status(401).json({ message: "SESSION_TERMINATED" });
      return;
    }

    // Raw pass-through: login active-session conflict body.
    if (this.isRecord(payload) && payload.code === "ACTIVE_SESSION_EXISTS") {
      res.status(status).json(payload);
      return;
    }

    // Preserve any object payload already carrying a machine `code` (e.g. USER_LIMIT_REACHED).
    if (this.isRecord(payload) && typeof payload.code === "string") {
      res.status(status).json({ statusCode: status, ...payload });
      return;
    }

    const body: {
      statusCode: number;
      code: string;
      message: string;
      errors?: FieldError[];
    } = {
      statusCode: status,
      code: CODE_BY_STATUS[status] ?? "INTERNAL_ERROR",
      message: rawMessage ?? "Internal server error",
    };

    const errors = this.extractFieldErrors(payload);
    if (errors) {
      body.errors = errors;
    }

    res.status(status).json(body);
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
  }

  private extractMessage(payload: unknown): string | undefined {
    if (typeof payload === "string") {
      return payload;
    }
    if (this.isRecord(payload)) {
      const message = payload.message;
      if (typeof message === "string") {
        return message;
      }
      if (Array.isArray(message) && message.length > 0 && typeof message[0] === "string") {
        return message[0];
      }
    }
    return undefined;
  }

  private extractFieldErrors(payload: unknown): FieldError[] | undefined {
    if (this.isRecord(payload) && Array.isArray(payload.message)) {
      return payload.message
        .filter((m): m is string => typeof m === "string")
        .map((m) => ({ field: "", message: m }));
    }
    return undefined;
  }
}
