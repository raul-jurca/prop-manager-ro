import type { UserSession } from "@/types/session.types";
import type { Role } from "@/lib/roles";

const now = Date.now();
const iso = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();

let sid = 0;
const id = () => `sess_${++sid}`;

interface Seed {
  userId: string;
  email: string;
  name: string;
  role: Role;
  orgId: string | null;
  orgName: string | null;
  sessions: Array<
    Partial<UserSession> & {
      browser: string;
      os: string;
      ipAddress: string;
      location: string;
      lastActivityMinAgo: number;
      loginMinAgo?: number;
      deviceType?: UserSession["deviceType"];
    }
  >;
}

const SEEDS: Seed[] = [
  {
    userId: "u-agent-1",
    email: "agent@viloana.ro",
    name: "Ion Popescu",
    role: "AGENT",
    orgId: "vila-oana",
    orgName: "Vila Oana SRL",
    sessions: [
      {
        browser: "Chrome 124",
        os: "Windows 11",
        ipAddress: "89.33.xx.xx",
        location: "Bucharest, RO",
        lastActivityMinAgo: 5,
        loginMinAgo: 240,
        deviceType: "desktop",
      },
      {
        browser: "Safari 17",
        os: "iOS 17",
        ipAddress: "91.42.xx.xx",
        location: "Cluj, RO",
        lastActivityMinAgo: 2,
        loginMinAgo: 60,
        deviceType: "mobile",
      },
      {
        browser: "Firefox 125",
        os: "macOS 14",
        ipAddress: "79.118.xx.xx",
        location: "Timișoara, RO",
        lastActivityMinAgo: 0,
        loginMinAgo: 10,
        deviceType: "desktop",
        isSuspicious: true,
        suspiciousReason: "Login from new location (Timișoara)",
      },
    ],
  },
  {
    userId: "u-owner-1",
    email: "owner@sunsetapt.ro",
    name: "Dan Georgescu",
    role: "OWNER",
    orgId: "sunset-apartments",
    orgName: "Sunset Apartments",
    sessions: [
      {
        browser: "Chrome 124",
        os: "Windows 11",
        ipAddress: "89.33.xx.xx",
        location: "Bucharest, RO",
        lastActivityMinAgo: 60,
        loginMinAgo: 180,
        deviceType: "desktop",
      },
      {
        browser: "Chrome 124",
        os: "Windows 11",
        ipAddress: "89.33.xx.xx",
        location: "Bucharest, RO",
        lastActivityMinAgo: 30,
        loginMinAgo: 90,
        deviceType: "desktop",
      },
    ],
  },
  {
    userId: "u-mgr-1",
    email: "manager@viloana.ro",
    name: "Maria Ionescu",
    role: "PUBLISHING_MANAGER",
    orgId: "vila-oana",
    orgName: "Vila Oana SRL",
    sessions: [
      {
        browser: "Chrome 124",
        os: "macOS 14",
        ipAddress: "89.33.xx.xx",
        location: "Bucharest, RO",
        lastActivityMinAgo: 10,
        loginMinAgo: 120,
        deviceType: "desktop",
        isCurrentSession: true,
      },
      {
        browser: "Edge 124",
        os: "Windows 11",
        ipAddress: "89.33.xx.xx",
        location: "Bucharest, RO",
        lastActivityMinAgo: 45,
        loginMinAgo: 150,
        deviceType: "desktop",
      },
    ],
  },
  {
    userId: "u-admin-1",
    email: "admin@coastalvillas.ro",
    name: "Elena Vasile",
    role: "ORG_ADMIN",
    orgId: "coastal-villas",
    orgName: "Coastal Villas",
    sessions: [
      {
        browser: "Chrome 124",
        os: "Windows 11",
        ipAddress: "82.77.xx.xx",
        location: "Constanța, RO",
        lastActivityMinAgo: 120,
        loginMinAgo: 360,
        deviceType: "desktop",
      },
      {
        browser: "Safari 17",
        os: "iPadOS 17",
        ipAddress: "82.77.xx.xx",
        location: "Constanța, RO",
        lastActivityMinAgo: 60,
        loginMinAgo: 180,
        deviceType: "tablet",
      },
      {
        browser: "Chrome 124",
        os: "Android 14",
        ipAddress: "85.122.xx.xx",
        location: "București, RO",
        lastActivityMinAgo: 20,
        loginMinAgo: 40,
        deviceType: "mobile",
        isSuspicious: true,
        suspiciousReason: "Unusual device (mobile) for admin account",
      },
    ],
  },
  {
    userId: "u-agent-2",
    email: "agent2@mountain.ro",
    name: "Radu Munteanu",
    role: "AGENT",
    orgId: "mountain-retreats",
    orgName: "Mountain Retreats",
    sessions: [
      {
        browser: "Firefox 125",
        os: "Ubuntu 22",
        ipAddress: "91.42.xx.xx",
        location: "Cluj, RO",
        lastActivityMinAgo: 180,
        loginMinAgo: 420,
        deviceType: "desktop",
      },
      {
        browser: "Chrome 124",
        os: "Windows 11",
        ipAddress: "86.55.xx.xx",
        location: "Brașov, RO",
        lastActivityMinAgo: 60,
        loginMinAgo: 90,
        deviceType: "desktop",
        isSuspicious: true,
        suspiciousReason: "Login from different city within 2 hours",
      },
    ],
  },
  {
    userId: "u-owner-2",
    email: "owner2@transylvania.ro",
    name: "Ana Constantin",
    role: "OWNER",
    orgId: "transylvania-bnb",
    orgName: "Transylvania B&B",
    sessions: [
      {
        browser: "Safari 17",
        os: "macOS 14",
        ipAddress: "78.96.xx.xx",
        location: "Sibiu, RO",
        lastActivityMinAgo: 240,
        loginMinAgo: 480,
        deviceType: "desktop",
      },
      {
        browser: "Chrome 124",
        os: "Windows 11",
        ipAddress: "78.96.xx.xx",
        location: "Sibiu, RO",
        lastActivityMinAgo: 120,
        loginMinAgo: 240,
        deviceType: "desktop",
      },
    ],
  },
];

export function buildMockSessions(): UserSession[] {
  const all: UserSession[] = [];
  for (const s of SEEDS) {
    for (const sess of s.sessions) {
      all.push({
        sessionId: id(),
        userId: s.userId,
        userEmail: s.email,
        userName: s.name,
        userRole: s.role,
        organizationId: s.orgId,
        organizationName: s.orgName,
        deviceType: sess.deviceType ?? "desktop",
        browser: sess.browser,
        os: sess.os,
        ipAddress: sess.ipAddress,
        location: sess.location,
        loginAt: iso(sess.loginMinAgo ?? 60),
        lastActivityAt: iso(sess.lastActivityMinAgo),
        isCurrentSession: sess.isCurrentSession ?? false,
        isSuspicious: sess.isSuspicious ?? false,
        suspiciousReason: sess.suspiciousReason,
      });
    }
  }

  // Padding non-concurrent sessions for "All Active Sessions" table
  const padNames: Array<{ name: string; email: string; role: Role; org: string; loc: string }> = [
    {
      name: "Cristian Dumitru",
      email: "cristian@publicare.ro",
      role: "PUBLISHING_MANAGER",
      org: "Vila Oana SRL",
      loc: "Bucharest, RO",
    },
    {
      name: "Andrei Popescu",
      email: "andrei@proprietar.ro",
      role: "OWNER",
      org: "Sunset Apartments",
      loc: "Iași, RO",
    },
    {
      name: "Mihai Vlad",
      email: "mihai@urbanstays.ro",
      role: "AGENT",
      org: "Urban Stays",
      loc: "Bucharest, RO",
    },
    {
      name: "Sorina Lup",
      email: "sorina@coastalvillas.ro",
      role: "AGENT",
      org: "Coastal Villas",
      loc: "Constanța, RO",
    },
    {
      name: "George Ene",
      email: "george@mountain.ro",
      role: "OWNER",
      org: "Mountain Retreats",
      loc: "Brașov, RO",
    },
    {
      name: "Iulia Marin",
      email: "iulia@transylvania.ro",
      role: "PUBLISHING_MANAGER",
      org: "Transylvania B&B",
      loc: "Sibiu, RO",
    },
    {
      name: "Paul Dinu",
      email: "paul@viloana.ro",
      role: "OWNER",
      org: "Vila Oana SRL",
      loc: "Bucharest, RO",
    },
    {
      name: "Diana Stan",
      email: "diana@sunsetapt.ro",
      role: "AGENT",
      org: "Sunset Apartments",
      loc: "Cluj, RO",
    },
  ];
  const browsers = ["Chrome 124", "Safari 17", "Firefox 125", "Edge 124"];
  const oses = ["Windows 11", "macOS 14", "Ubuntu 22", "iOS 17"];

  for (let i = 0; i < padNames.length; i++) {
    const p = padNames[i];
    all.push({
      sessionId: id(),
      userId: `u-pad-${i}`,
      userEmail: p.email,
      userName: p.name,
      userRole: p.role,
      organizationId: p.org.toLowerCase().replace(/\s+/g, "-"),
      organizationName: p.org,
      deviceType: "desktop",
      browser: browsers[i % browsers.length],
      os: oses[i % oses.length],
      ipAddress: `88.${20 + i}.xx.xx`,
      location: p.loc,
      loginAt: iso(60 + i * 30),
      lastActivityAt: iso(i * 7),
      isCurrentSession: false,
      isSuspicious: false,
    });
  }

  return all;
}

export const TOTAL_ACTIVE_SESSIONS = 143;
export const USERS_ONLINE_NOW = 89;
