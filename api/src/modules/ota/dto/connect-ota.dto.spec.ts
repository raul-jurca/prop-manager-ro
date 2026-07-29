import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ConnectOtaDto } from "./connect-ota.dto";

async function errorsFor(payload: Record<string, unknown>): Promise<string[]> {
  const dto = plainToInstance(ConnectOtaDto, payload);
  const errors = await validate(dto);
  return errors.map((e) => e.property);
}

describe("ConnectOtaDto", () => {
  it("accepts a valid platform + credentials object", async () => {
    expect(await errorsFor({ platform: "Booking", credentials: { apiKey: "x" } })).toEqual([]);
  });

  it("rejects an unknown platform", async () => {
    expect(await errorsFor({ platform: "Trivago", credentials: {} })).toContain("platform");
  });

  it("rejects non-object credentials", async () => {
    expect(await errorsFor({ platform: "Airbnb", credentials: "nope" })).toContain("credentials");
  });
});
