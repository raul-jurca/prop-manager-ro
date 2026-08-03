import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ReportQueryDto } from "./report-query.dto";

describe("ReportQueryDto", () => {
  it("accepts an empty query (organizationId/from/to are all optional)", async () => {
    const dto = plainToInstance(ReportQueryDto, {});
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("accepts organizationId with ISO date-only from/to", async () => {
    const dto = plainToInstance(ReportQueryDto, {
      organizationId: "org-1",
      from: "2026-07-01",
      to: "2026-07-05",
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("accepts full ISO timestamps for from/to", async () => {
    const dto = plainToInstance(ReportQueryDto, {
      from: "2026-07-01T08:30:00.000Z",
      to: "2026-07-05T23:59:59.000Z",
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("rejects a non-ISO from value", async () => {
    const dto = plainToInstance(ReportQueryDto, { from: "not-a-date" });
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe("from");
  });

  it("rejects a non-ISO to value", async () => {
    const dto = plainToInstance(ReportQueryDto, { to: "07/05/2026" });
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe("to");
  });
});
