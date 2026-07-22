import { User } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { UsersRepository } from "./users.repository";

function makePrismaMock() {
  return {
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  } as unknown as PrismaService;
}

describe("UsersRepository (reads)", () => {
  it("findMany delegates to prisma.user.findMany ordered by created_at desc", async () => {
    const prisma = makePrismaMock();
    (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: "u1" } as User]);
    const repo = new UsersRepository(prisma);

    const result = await repo.findMany({ organization_id: "org_1" });

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { organization_id: "org_1" },
      orderBy: { created_at: "desc" },
    });
    expect(result).toEqual([{ id: "u1" }]);
  });

  it("findById delegates to prisma.user.findUnique by id", async () => {
    const prisma = makePrismaMock();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "u1" } as User);
    const repo = new UsersRepository(prisma);

    const result = await repo.findById("u1");

    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" } });
    expect(result).toEqual({ id: "u1" });
  });

  it("findByEmail delegates to prisma.user.findUnique by email", async () => {
    const prisma = makePrismaMock();
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    const repo = new UsersRepository(prisma);

    const result = await repo.findByEmail("nobody@example.com");

    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: "nobody@example.com" } });
    expect(result).toBeNull();
  });
});
