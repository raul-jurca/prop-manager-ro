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
    {
      email: "sysadmin@demo.ro",
      role: "SYSTEM_ADMINISTRATOR",
      firstName: "Sys",
      lastName: "Admin",
      orgId: null,
    },
    {
      email: "admin@demo.ro",
      role: "ORG_ADMIN",
      firstName: "Org",
      lastName: "Admin",
      orgId: org.id,
    },
    {
      email: "manager@demo.ro",
      role: "PUBLISHING_MANAGER",
      firstName: "Pub",
      lastName: "Manager",
      orgId: org.id,
    },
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

  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@demo.ro" } });
  const agent = await prisma.user.findUniqueOrThrow({ where: { email: "agent@demo.ro" } });

  await prisma.tenantBranding.upsert({
    where: { organization_id: org.id },
    update: {},
    create: {
      organization_id: org.id,
      slug: "demo",
      organizationName: org.name,
      logoAltText: "Demo Rentals logo",
      loginImageUrl: "https://cdn.staymanager.app/demo/branding/login.jpg",
      loginImageAlt: "Demo Rentals login",
      tagline: "Manage your rentals with ease",
      primaryColor: "#4F46E5",
    },
  });

  const property = await prisma.property.upsert({
    where: { id: "seed-property-1" },
    update: {},
    create: {
      id: "seed-property-1",
      organization_id: org.id,
      owner_id: owner.id,
      name: "Apartament Central 2 camere",
      address: "Str. Lipscani 10",
      city: "Bucharest",
      county: "Bucharest",
      status: "ACTIVE",
      thumbnailUrl: "https://cdn.staymanager.app/demo/properties/seed-1.jpg",
      propertyType: "Apartament",
      rooms: 2,
      bathrooms: 1,
      maxGuests: 4,
      floorArea: 55,
    },
  });

  await prisma.listing.upsert({
    where: { id: "seed-listing-1" },
    update: {},
    create: {
      id: "seed-listing-1",
      organization_id: org.id,
      property_id: property.id,
      assigned_agent_id: agent.id,
      title: "Cozy 2BR in Old Town",
      status: "DRAFT",
    },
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
