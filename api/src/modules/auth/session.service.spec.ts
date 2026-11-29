import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { SessionService } from "./session.service";

describe("SessionService.deactivateOne", () => {
  it("deactivates only the matching, currently-active session", async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = { userSession: { updateMany } } as unknown as Prisma.TransactionClient;
    const service = new SessionService({} as PrismaService);

    const result = await service.deactivateOne(tx, "sess_1");

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: "sess_1", isActive: true },
      data: { isActive: false, terminatedAt: expect.any(Date) },
    });
    expect(result.count).toBe(1);
  });

  it("is a no-op (count 0) when the session is already inactive", async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const tx = { userSession: { updateMany } } as unknown as Prisma.TransactionClient;
    const service = new SessionService({} as PrismaService);

    const result = await service.deactivateOne(tx, "sess_2");

    expect(result.count).toBe(0);
  });
});
