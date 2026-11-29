import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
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

  it("ignores query keys named like the derived getters instead of throwing", async () => {
    const dto = plainToInstance(PaginationQueryDto, {
      skip: "5",
      limitValue: "5",
      pageValue: "5",
      wantsEnvelope: "1",
    });
    expect(dto).toMatchObject({ skip: 0, limitValue: 20, pageValue: 1, wantsEnvelope: false });
    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
  });

  it("uses a subclass DEFAULT_LIMIT", () => {
    class BigPages extends PaginationQueryDto {
      static override readonly DEFAULT_LIMIT = 50;
    }
    expect(plainToInstance(BigPages, {}).limitValue).toBe(50);
    expect(plainToInstance(BigPages, { limit: "7" }).limitValue).toBe(7);
  });

  it("computes skip from page and limit", () => {
    const dto = plainToInstance(PaginationQueryDto, { page: "3", limit: "10" });
    expect(dto.skip).toBe(20);
  });
});
