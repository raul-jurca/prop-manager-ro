import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { AuditQueryDto } from "./audit-query.dto";

describe("AuditQueryDto", () => {
  it("accepts an empty query and inherits pagination defaults", () => {
    const dto = plainToInstance(AuditQueryDto, {});
    const errors = validateSync(dto);
    expect(errors).toHaveLength(0);
    expect(dto.pageValue).toBe(1);
    expect(dto.limitValue).toBe(20);
    expect(dto.skip).toBe(0);
  });

  it("accepts entity/actor/from/to/organizationId filters", () => {
    const dto = plainToInstance(AuditQueryDto, {
      entity: "Listing",
      actor: "user-1",
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-31T23:59:59.000Z",
      organizationId: "org-1",
    });
    const errors = validateSync(dto);
    expect(errors).toHaveLength(0);
    expect(dto.entity).toBe("Listing");
    expect(dto.actor).toBe("user-1");
    expect(dto.from).toBe("2026-01-01T00:00:00.000Z");
    expect(dto.organizationId).toBe("org-1");
  });

  it("rejects an invalid ISO date for from", () => {
    const dto = plainToInstance(AuditQueryDto, { from: "not-a-date" });
    const errors = validateSync(dto);
    expect(errors.some((e) => e.property === "from")).toBe(true);
  });

  it("rejects an invalid ISO date for to", () => {
    const dto = plainToInstance(AuditQueryDto, { to: "not-a-date" });
    const errors = validateSync(dto);
    expect(errors.some((e) => e.property === "to")).toBe(true);
  });

  it("accepts an action and a Role or SYSTEM role filter", () => {
    for (const role of ["ORG_ADMIN", "SYSTEM"]) {
      const dto = plainToInstance(AuditQueryDto, { action: "listing.transition", role });
      expect(validateSync(dto)).toHaveLength(0);
      expect(dto.role).toBe(role);
    }
  });

  it("rejects an unknown role filter", () => {
    const dto = plainToInstance(AuditQueryDto, { role: "ROOT" });
    const errors = validateSync(dto);
    expect(errors.map((e) => e.property)).toEqual(["role"]);
  });
});
