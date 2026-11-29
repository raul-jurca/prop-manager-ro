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

  it("accepts read=1 alone", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { read: "1" });
    expect(await validate(dto)).toHaveLength(0);
  });

  it("rejects unread=1 together with read=1", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { unread: "1", read: "1" });
    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe("read");
  });

  it("accepts unread=0 with read=1", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { unread: "0", read: "1" });
    expect(await validate(dto)).toHaveLength(0);
  });

  it("rejects an invalid read value", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { read: "true" });
    const errors = await validate(dto);

    expect(errors.map((e) => e.property)).toEqual(["read"]);
  });

  it("splits a comma-separated type list and trims blanks", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { type: "LISTING_RETURNED, GENERIC," });
    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.type).toEqual(["LISTING_RETURNED", "GENERIC"]);
  });

  it("rejects an unknown notification type", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { type: "GENERIC,NOPE" });
    const errors = await validate(dto);

    expect(errors.map((e) => e.property)).toEqual(["type"]);
  });

  it("treats an empty type list as no filter", async () => {
    for (const type of ["", ","]) {
      const dto = plainToInstance(NotificationsQueryDto, { type });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.type).toBeUndefined();
    }
  });
});
