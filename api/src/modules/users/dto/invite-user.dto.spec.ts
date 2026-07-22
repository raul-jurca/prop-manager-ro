import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { InviteUserDto } from "./invite-user.dto";

describe("InviteUserDto", () => {
  it("passes with a valid payload", async () => {
    const dto = plainToInstance(InviteUserDto, {
      name: "Maria Ionescu",
      email: "maria@agent.ro",
      role: "AGENT",
      organization_id: "org_1",
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it("fails on an invalid email", async () => {
    const dto = plainToInstance(InviteUserDto, {
      name: "Maria Ionescu",
      email: "not-an-email",
      role: "AGENT",
      organization_id: "org_1",
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "email")).toBe(true);
  });

  it("fails on an unknown role", async () => {
    const dto = plainToInstance(InviteUserDto, {
      name: "Maria Ionescu",
      email: "maria@agent.ro",
      role: "SUPERHERO",
      organization_id: "org_1",
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "role")).toBe(true);
  });

  it("fails when name is empty", async () => {
    const dto = plainToInstance(InviteUserDto, {
      name: "",
      email: "maria@agent.ro",
      role: "AGENT",
      organization_id: "org_1",
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "name")).toBe(true);
  });

  it("fails when organization_id is missing", async () => {
    const dto = plainToInstance(InviteUserDto, {
      name: "Maria Ionescu",
      email: "maria@agent.ro",
      role: "AGENT",
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "organization_id")).toBe(true);
  });
});
