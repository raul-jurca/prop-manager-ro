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

describe("SessionService.deactivateAllForUser", () => {
  it("ends the user's active sessions in one statement and returns exactly those rows", async () => {
    const updateManyAndReturn = jest.fn().mockResolvedValue([
      { id: "s1", user_id: "u1", organization_id: "org1" },
      { id: "s2", user_id: "u1", organization_id: "org1" },
    ]);
    const tx = { userSession: { updateManyAndReturn } } as unknown as Prisma.TransactionClient;
    const service = new SessionService({} as PrismaService);

    const ended = await service.deactivateAllForUser(tx, "u1");

    expect(updateManyAndReturn).toHaveBeenCalledWith({
      where: { user_id: "u1", isActive: true },
      data: { isActive: false, terminatedAt: expect.any(Date) },
      select: { id: true, user_id: true, organization_id: true },
    });
    expect(ended).toEqual([
      { sessionId: "s1", userId: "u1", organizationId: "org1" },
      { sessionId: "s2", userId: "u1", organizationId: "org1" },
    ]);
  });
});
