import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ReturnListingDto } from "./return-listing.dto";

describe("ReturnListingDto", () => {
  it("rejects a reason shorter than 20 chars", async () => {
    const dto = plainToInstance(ReturnListingDto, { reason: "too short" });
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe("reason");
    expect(errors[0].constraints).toHaveProperty("minLength");
  });

  it("rejects a missing reason", async () => {
    const dto = plainToInstance(ReturnListingDto, {});
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("accepts a reason of exactly 20 chars", async () => {
    const dto = plainToInstance(ReturnListingDto, { reason: "a".repeat(20) });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("accepts a longer, realistic reason", async () => {
    const dto = plainToInstance(ReturnListingDto, {
      reason: "Photos are blurry and the house rules section is empty.",
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });
});
