import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateUserDto } from "./update-user.dto";

async function errorsFor(payload: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(UpdateUserDto, payload));
  return errors.map((e) => e.property);
}

describe("UpdateUserDto", () => {
  it("passes with an empty payload (every field optional)", async () => {
    expect(await errorsFor({})).toEqual([]);
  });

  it("passes with name, phone and mfaMethod", async () => {
    expect(
      await errorsFor({ name: "Maria Ionescu", phone: "+40700000000", mfaMethod: "phone" }),
    ).toEqual([]);
  });

  it("trims the name", () => {
    const dto = plainToInstance(UpdateUserDto, { name: "  Maria Ionescu  " });
    expect(dto.name).toBe("Maria Ionescu");
  });

  it("rejects a blank or whitespace-only name", async () => {
    expect(await errorsFor({ name: "" })).toEqual(["name"]);
    expect(await errorsFor({ name: "   " })).toEqual(["name"]);
  });

  it("rejects a null name and a name over 200 characters", async () => {
    expect(await errorsFor({ name: null })).toEqual(["name"]);
    expect(await errorsFor({ name: "a".repeat(201) })).toEqual(["name"]);
  });

  it("accepts null phone (clears it) but rejects a non-string phone", async () => {
    expect(await errorsFor({ phone: null })).toEqual([]);
    expect(await errorsFor({ phone: 123 })).toEqual(["phone"]);
  });

  it("turns a blank phone into null and trims a phone", () => {
    expect(plainToInstance(UpdateUserDto, { phone: "  " }).phone).toBeNull();
    expect(plainToInstance(UpdateUserDto, { phone: " +40700 " }).phone).toBe("+40700");
  });

  it("rejects an unknown or null mfaMethod", async () => {
    expect(await errorsFor({ mfaMethod: "sms" })).toEqual(["mfaMethod"]);
    expect(await errorsFor({ mfaMethod: null })).toEqual(["mfaMethod"]);
  });
});
