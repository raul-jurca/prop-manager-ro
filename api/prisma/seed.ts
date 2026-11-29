import {
  BookingStatus,
  ListingStatus,
  OtaPlatform,
  PrismaClient,
  Role,
  UserStatus,
} from "@prisma/client";
import * as bcrypt from "bcrypt";
import {
  REQUIRED_DOC_KINDS,
  REQUIRED_PHOTOS,
} from "../src/modules/listings/state-machine/checklist.evaluator";

const prisma = new PrismaClient();

const DEV_PASSWORD = "Password123!";

/**
 * Seeded listing files (no objects behind them). Photo URLs are reachable placeholders; keys follow
 * the api/CLAUDE.md §7 shapes with a fixed `seed` name instead of a uuid, so `parseKey` rejects them
 * and replacing / deleting a seeded file never deletes an object. Downloading a seeded document
 * answers 404 FILE_NOT_FOUND.
 */
const seedPhotoKey = (orgId: string, listingId: string, i: number): string =>
  `${orgId}/listings/${listingId}/photos/seed-${i + 1}.jpg`;
const seedPhotoUrl = (listingId: string, i: number): string =>
  `https://picsum.photos/seed/${listingId}-${i + 1}/1200/800`;
const seedDocumentKey = (orgId: string, listingId: string, kind: string): string =>
  `${orgId}/listings/${listingId}/documents/${kind}/seed.pdf`;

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

  // Complete listings (every checklist section done) so the review → approve → publish → OTA flow
  // can be exercised end to end. Upserts with `update: {}`: re-running the seed never fails and
  // never resets a listing whose status was advanced by manual testing.
  const completeListings: Array<{
    id: string;
    title: string;
    status: ListingStatus;
    otaPlatforms: OtaPlatform[];
  }> = [
    {
      id: "seed-listing-ready",
      title: "Sunny Loft near Cismigiu",
      status: "IN_PROGRESS",
      otaPlatforms: ["Booking", "Airbnb"],
    },
    {
      id: "seed-listing-pending",
      title: "Quiet Studio in Cotroceni",
      status: "PENDING_APPROVAL",
      otaPlatforms: [],
    },
    {
      id: "seed-listing-approved",
      title: "Old Town Penthouse with Terrace",
      status: "APPROVED",
      otaPlatforms: ["Booking", "Airbnb"],
    },
  ];
  const orgScope = { organization_id: org.id };

  for (const l of completeListings) {
    await prisma.listing.upsert({
      where: { id: l.id },
      update: {},
      create: {
        id: l.id,
        organization_id: org.id,
        property_id: property.id,
        assigned_agent_id: agent.id,
        title: l.title,
        status: l.status,
        otaPlatforms: l.otaPlatforms,
        description:
          "Bright, fully renovated apartment in the heart of Bucharest, a short walk from the " +
          "Old Town, parks and metro. Fast Wi-Fi, a fully equipped kitchen, air conditioning and " +
          "a comfortable queen bed make it ideal for both business trips and city breaks.",
        houseRules: "No smoking, no parties, quiet hours between 22:00 and 08:00.",
        defaultAvailability: "available",
        checkinInfo: "Self check-in with a key lockbox next to the entrance door.",
        checkinDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
        photos: {
          create: Array.from({ length: REQUIRED_PHOTOS }, (_, i) => ({
            ...orgScope,
            r2Key: seedPhotoKey(org.id, l.id, i),
            url: seedPhotoUrl(l.id, i),
            position: i,
          })),
        },
        amenities: { create: ["WiFi", "AC", "Kitchen"].map((key) => ({ ...orgScope, key })) },
        pricing: {
          create: { ...orgScope, minPrice: 200, defaultPrice: 280, cleaningFee: 80, cityTax: 10 },
        },
        documents: {
          create: REQUIRED_DOC_KINDS.map((kind) => ({
            ...orgScope,
            kind,
            r2Key: seedDocumentKey(org.id, l.id, kind),
            fileName: `${kind}.pdf`,
            mimeType: "application/pdf",
            sizeBytes: 102400,
          })),
        },
      },
    });
  }

  // Listings seeded before step 6 carry keys / URLs that predate api/CLAUDE.md §7 (photo URLs
  // 404, document keys under `/document/`). Rewrite only those legacy values, so re-seeding an
  // existing dev DB fixes it and never touches a photo / document uploaded since.
  let fixedPhotos = 0;
  let fixedDocuments = 0;
  const seededIds = completeListings.map((l) => l.id);
  const legacyRows =
    (await prisma.listingPhoto.count({
      where: {
        listing_id: { in: seededIds },
        url: { startsWith: "https://cdn.staymanager.app/demo/listings/" },
      },
    })) +
    (await prisma.listingDocument.count({
      where: { listing_id: { in: seededIds }, r2Key: { contains: "/document/" } },
    }));
  for (const l of legacyRows > 0 ? completeListings : []) {
    for (let i = 0; i < REQUIRED_PHOTOS; i++) {
      const { count } = await prisma.listingPhoto.updateMany({
        where: {
          listing_id: l.id,
          position: i,
          url: `https://cdn.staymanager.app/demo/listings/${l.id}/${i + 1}.jpg`,
        },
        data: { r2Key: seedPhotoKey(org.id, l.id, i), url: seedPhotoUrl(l.id, i) },
      });
      fixedPhotos += count;
    }
    for (const kind of REQUIRED_DOC_KINDS) {
      const { count } = await prisma.listingDocument.updateMany({
        where: { listing_id: l.id, kind, r2Key: `${org.id}/document/${l.id}-${kind}.pdf` },
        data: { r2Key: seedDocumentKey(org.id, l.id, kind) },
      });
      fixedDocuments += count;
    }
  }
  if (fixedPhotos + fixedDocuments > 0) {
    console.log(
      `Fixed legacy seed files: ${fixedPhotos} photo URL(s), ${fixedDocuments} document key(s).`,
    );
  }

  const property2 = await prisma.property.upsert({
    where: { id: "seed-property-2" },
    update: {},
    create: {
      id: "seed-property-2",
      organization_id: org.id,
      owner_id: owner.id,
      name: "Vilă Brașov",
      address: "Str. Poienii 5",
      city: "Brașov",
      county: "Brașov",
      status: "ACTIVE",
      thumbnailUrl: "https://cdn.staymanager.app/demo/properties/seed-2.jpg",
      propertyType: "Vila",
      rooms: 4,
      bathrooms: 3,
      maxGuests: 8,
      floorArea: 180,
    },
  });

  const bookingCount = await seedBookings(org.id, [
    { id: property.id, nightlyRate: 280, listingId: "seed-listing-approved" },
    { id: property2.id, nightlyRate: 450, listingId: null },
  ]);

  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@demo.ro" } });
  const messageCount = await seedThreads(org.id, [
    {
      id: "seed-thread-1",
      property: property,
      ownerId: owner.id,
      otherId: agent.id,
      // [from owner?, hours ago, body] — the last one, from the agent, stays unread by the owner.
      messages: [
        [true, 47, "Bună! Când putem programa ședința foto pentru apartament?"],
        [false, 46, "Bună ziua! Joi la ora 11 ar fi perfect pentru fotograf."],
        [true, 30, "Joi e în regulă. Las cheile la recepție."],
        [false, 26, "Mulțumesc! Am primit cheile, totul e pregătit."],
        [false, 2, "Pozele sunt gata, le-am încărcat în anunț. Vă rog să le verificați."],
      ],
    },
    {
      id: "seed-thread-2",
      property: property2,
      ownerId: owner.id,
      otherId: admin.id,
      messages: [
        [false, 20, "Am adăugat Vila Brașov în portofoliu. Mai aveți nevoie de ceva?"],
        [true, 18, "Totul e în regulă, mulțumesc!"],
      ],
    },
  ]);

  console.log(
    `Seeded org ${org.id}, ${users.length} users, 2 properties, ${bookingCount} bookings ` +
      `(1 cancelled), 1 calendar block and 2 message threads (${messageCount} messages). ` +
      `Dev password: ${DEV_PASSWORD}`,
  );
}

/**
 * Demo owner threads (`seed-thread-<n>`, messages `seed-message-<n>`), dates relative to the
 * run. Both participants have read everything except the last message of a thread when it
 * came from the other side, which stays unread by the owner. Returns the number of messages.
 */
async function seedThreads(
  organizationId: string,
  threads: Array<{
    id: string;
    property: { id: string; name: string };
    ownerId: string;
    otherId: string;
    messages: Array<[fromOwner: boolean, hoursAgo: number, body: string]>;
  }>,
): Promise<number> {
  const now = Date.now();
  const hoursAgo = (hours: number): Date => new Date(now - hours * 3_600_000);
  let n = 0;
  for (const thread of threads) {
    const times = thread.messages.map(([, hours]) => hoursAgo(hours));
    const lastMessageAt = times[times.length - 1];
    const data = {
      organization_id: organizationId,
      property_id: thread.property.id,
      subject: thread.property.name,
      lastMessageAt,
      created_at: times[0],
    };
    await prisma.messageThread.upsert({
      where: { id: thread.id },
      update: data,
      create: { id: thread.id, ...data },
    });

    for (const [k, [fromOwner, , body]] of thread.messages.entries()) {
      n += 1;
      const message = {
        organization_id: organizationId,
        thread_id: thread.id,
        from_user_id: fromOwner ? thread.ownerId : thread.otherId,
        body,
        created_at: times[k],
      };
      await prisma.message.upsert({
        where: { id: `seed-message-${n}` },
        update: message,
        create: { id: `seed-message-${n}`, ...message },
      });
    }

    const [lastFromOwner] = thread.messages[thread.messages.length - 1];
    const ownerReadAt = lastFromOwner ? lastMessageAt : times[times.length - 2];
    for (const [userId, lastReadAt] of [
      [thread.ownerId, ownerReadAt],
      [thread.otherId, lastMessageAt],
    ] as const) {
      await prisma.messageThreadParticipant.upsert({
        where: { thread_id_user_id: { thread_id: thread.id, user_id: userId } },
        update: { lastReadAt },
        create: { thread_id: thread.id, user_id: userId, lastReadAt },
      });
    }
  }
  return n;
}

const GUESTS = [
  "Ana Popescu",
  "Mihai Ionescu",
  "Elena Dumitrescu",
  "Andrei Georgescu",
  "Ioana Stan",
  "Radu Marin",
  "Cristina Matei",
];
const SOURCES: Array<OtaPlatform | null> = ["Booking", "Airbnb", null, "VRBO"];
/** [check-in day, check-out day] of the 3 stays seeded per property and month (never overlapping,
 * and clear of the calendar block on days 12–13 and the cancelled stay on days 7–10). */
const STAYS: Array<[number, number]> = [
  [2, 5],
  [15, 19],
  [23, 26],
];
const MONTH_OFFSETS = [-5, -4, -3, -2, -1, 0, 1];

/** UTC midnight of `day` in the month `offset` months from the current one. */
function monthDay(offset: number, day: number, now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, day));
}

/**
 * Demo bookings (3 per property and month, month −5 → +1 relative to the run), one cancelled
 * booking and one calendar block. Stable ids; `update` refreshes dates and status so re-seeding
 * keeps the demo current. Returns the number of bookings written.
 */
async function seedBookings(
  organizationId: string,
  properties: Array<{ id: string; nightlyRate: number; listingId: string | null }>,
): Promise<number> {
  let n = 0;
  for (const [p, prop] of properties.entries()) {
    for (const offset of MONTH_OFFSETS) {
      for (const [k, [inDay, outDay]] of STAYS.entries()) {
        n += 1;
        const nights = outDay - inDay;
        const data = {
          organization_id: organizationId,
          property_id: prop.id,
          listing_id: k === 0 ? prop.listingId : null,
          guestName: GUESTS[(n + p) % GUESTS.length],
          guestEmail: k === 1 ? `guest${n}@example.com` : null,
          checkIn: monthDay(offset, inDay),
          checkOut: monthDay(offset, outDay),
          totalAmount: nights * prop.nightlyRate + ((n * 37) % 5) * 20,
          currency: "RON",
          source: SOURCES[n % SOURCES.length],
          externalRef: null,
          status: BookingStatus.CONFIRMED,
          cancelledAt: null,
          cancelReason: null,
        };
        await prisma.booking.upsert({
          where: { id: `seed-booking-${n}` },
          update: data,
          create: { id: `seed-booking-${n}`, ...data },
        });
      }
    }
  }

  const [first] = properties;
  const cancelled = {
    organization_id: organizationId,
    property_id: first.id,
    listing_id: first.listingId,
    guestName: "Victor Petrescu",
    guestEmail: "victor@example.com",
    checkIn: monthDay(0, 7),
    checkOut: monthDay(0, 10),
    totalAmount: 3 * first.nightlyRate,
    currency: "RON",
    source: OtaPlatform.Booking,
    externalRef: null,
    status: BookingStatus.CANCELLED,
    cancelledAt: monthDay(0, 1),
    cancelReason: "Guest cancelled",
  };
  await prisma.booking.upsert({
    where: { id: "seed-booking-cancelled" },
    update: cancelled,
    create: { id: "seed-booking-cancelled", ...cancelled },
  });

  const block = {
    organization_id: organizationId,
    listing_id: "seed-listing-approved",
    startDate: monthDay(0, 12),
    endDate: monthDay(0, 13),
    reason: "Maintenance",
  };
  await prisma.listingCalendarBlock.upsert({
    where: { id: "seed-block-1" },
    update: block,
    create: { id: "seed-block-1", ...block },
  });

  return n + 1;
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
