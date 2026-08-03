import { AccessTokenPayload } from "../auth/auth.types";
import { AuditController } from "./audit.controller";
import { AuditQueryDto } from "./dto/audit-query.dto";

function sysAdmin(): AccessTokenPayload {
  return {
    sub: "root-1",
    email: "root@sys.ro",
    role: "SYSTEM_ADMINISTRATOR",
    organization_id: null,
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

describe("AuditController", () => {
  const findAll = jest.fn();
  const findOne = jest.fn();
  const controller = new AuditController({ findAll, findOne } as never);

  beforeEach(() => jest.clearAllMocks());

  it("delegates findAll to the service with the current user and query", async () => {
    findAll.mockResolvedValue({ data: [], meta: { total: 0, page: 1, limit: 20 } });
    const query = new AuditQueryDto();
    const user = sysAdmin();
    const result = await controller.findAll(user, query);
    expect(findAll).toHaveBeenCalledWith(user, query);
    expect(result).toEqual({ data: [], meta: { total: 0, page: 1, limit: 20 } });
  });

  it("wraps findOne's result in a { data } envelope", async () => {
    findOne.mockResolvedValue({ id: "log-1" });
    const user = sysAdmin();
    const result = await controller.findOne(user, "log-1");
    expect(findOne).toHaveBeenCalledWith(user, "log-1");
    expect(result).toEqual({ data: { id: "log-1" } });
  });
});
