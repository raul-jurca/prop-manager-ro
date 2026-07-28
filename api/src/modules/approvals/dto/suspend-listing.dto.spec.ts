import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { SuspendListingDto } from "./suspend-listing.dto";

describe("SuspendListingDto", () => {
  it("rejects a reason shorter than 10 chars", async () => {
    const dto = plainToInstance(SuspendListingDto, { reason: "too short" });
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe("reason");
    expect(errors[0].constraints).toHaveProperty("minLength");
  });

  it("rejects a missing reason", async () => {
    const dto = plainToInstance(SuspendListingDto, {});
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("accepts a reason of exactly 10 chars", async () => {
    const dto = plainToInstance(SuspendListingDto, { reason: "1234567890" });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("accepts a longer, realistic reason", async () => {
    const dto = plainToInstance(SuspendListingDto, {
      reason: "Owner requested a temporary pause.",
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });
});
