import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { NotificationsQueryDto } from "./notifications-query.dto";

describe("NotificationsQueryDto", () => {
  it("accepts unread=1 and inherits pagination defaults", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { unread: "1" });
    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.unread).toBe("1");
    expect(dto.pageValue).toBe(1);
    expect(dto.limitValue).toBe(20);
    expect(dto.skip).toBe(0);
  });

  it("rejects an invalid unread value", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { unread: "yes" });
    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe("unread");
  });

  it("clamps page/limit like the base PaginationQueryDto", () => {
    const dto = plainToInstance(NotificationsQueryDto, { page: "3", limit: "500" });

    expect(dto.pageValue).toBe(3);
    expect(dto.limitValue).toBe(100);
    expect(dto.skip).toBe(200);
  });
});
