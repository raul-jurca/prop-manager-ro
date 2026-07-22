import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateRoleDto } from "./update-role.dto";

describe("UpdateRoleDto", () => {
  it("passes with a known role", async () => {
    const dto = plainToInstance(UpdateRoleDto, { role: "PUBLISHING_MANAGER" });
    expect(await validate(dto)).toHaveLength(0);
  });

  it("fails with an unknown role", async () => {
    const dto = plainToInstance(UpdateRoleDto, { role: "SUPERHERO" });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "role")).toBe(true);
  });
});
