import { CallHandler, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { firstValueFrom, of } from "rxjs";
import { EnvelopeInterceptor } from "./envelope.interceptor";

function ctx(): ExecutionContext {
  return { getHandler: () => ({}), getClass: () => ({}) } as unknown as ExecutionContext;
}
const next = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe("EnvelopeInterceptor", () => {
  it("wraps when @UseEnvelope is present", async () => {
    const reflector = { getAllAndOverride: () => true } as unknown as Reflector;
    const interceptor = new EnvelopeInterceptor(reflector);
    const result = await firstValueFrom(interceptor.intercept(ctx(), next([1, 2])));
    expect(result).toEqual({ data: [1, 2] });
  });

  it("leaves the response raw when the decorator is absent", async () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const interceptor = new EnvelopeInterceptor(reflector);
    const result = await firstValueFrom(interceptor.intercept(ctx(), next([1, 2])));
    expect(result).toEqual([1, 2]);
  });
});
