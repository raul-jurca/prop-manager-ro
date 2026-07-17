import { plainToInstance } from "class-transformer";
import { PaginationQueryDto } from "./pagination-query.dto";

describe("PaginationQueryDto", () => {
  it("defaults page=1, limit=20", () => {
    const dto = plainToInstance(PaginationQueryDto, {});
    expect(dto.pageValue).toBe(1);
    expect(dto.limitValue).toBe(20);
    expect(dto.skip).toBe(0);
  });

  it("clamps limit to 100 and page to >= 1", () => {
    const dto = plainToInstance(PaginationQueryDto, { page: "0", limit: "500" });
    expect(dto.pageValue).toBe(1);
    expect(dto.limitValue).toBe(100);
  });

  it("computes skip from page and limit", () => {
    const dto = plainToInstance(PaginationQueryDto, { page: "3", limit: "10" });
    expect(dto.skip).toBe(20);
  });
});
