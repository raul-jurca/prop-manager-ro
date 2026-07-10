import { PrismaClient, Role, UserStatus } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

const DEV_PASSWORD = "Password123!";

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(DEV_PASSWORD, 12);

  const org = await prisma.organization.upsert({
    where: { subdomain: "demo" },
    update: {},
    create: {
      name: "Demo Rentals SRL",
      cui: "RO12345678",
      legalForm: "SRL",
      registrationNumber: "J40/1234/2020",
      address: "Str. Exemplu 1",
      city: "Bucharest",
      county: "Bucharest",
      contactEmail: "contact@demo.ro",
      contactPhone: "+40700000000",
      website: "https://demo.ro",
      subdomain: "demo",
      plan: "Basic",
      status: "ACTIVE",
      billingEmail: "billing@demo.ro",
      renewalDate: new Date("2027-01-01T00:00:00.000Z"),
    },
  });

  const users: Array<{
    email: string;
    role: Role;
    firstName: string;
    lastName: string;
    orgId: string | null;
  }> = [
    { email: "sysadmin@demo.ro", role: "SYSTEM_ADMINISTRATOR", firstName: "Sys", lastName: "Admin", orgId: null },
    { email: "admin@demo.ro", role: "ORG_ADMIN", firstName: "Org", lastName: "Admin", orgId: org.id },
    { email: "manager@demo.ro", role: "PUBLISHING_MANAGER", firstName: "Pub", lastName: "Manager", orgId: org.id },
    { email: "agent@demo.ro", role: "AGENT", firstName: "Aria", lastName: "Agent", orgId: org.id },
    { email: "owner@demo.ro", role: "OWNER", firstName: "Owen", lastName: "Owner", orgId: org.id },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        avatarInitials: `${u.firstName[0]}${u.lastName[0]}`,
        role: u.role,
        status: UserStatus.ACTIVE,
        organization_id: u.orgId,
      },
    });
  }

  const activeInOrg = users.filter((u) => u.orgId === org.id).length;
  await prisma.organization.update({
    where: { id: org.id },
    data: { currentUserCount: activeInOrg },
  });

  console.log(`Seeded org ${org.id} and ${users.length} users. Dev password: ${DEV_PASSWORD}`);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
