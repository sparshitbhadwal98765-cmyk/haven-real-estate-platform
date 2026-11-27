import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { auth } from "../src/lib/auth";
import { db, sqlClient } from "../src/lib/db";
import { buildDemoListings } from "./demo-listings";
import {
  favorites,
  inquiries,
  inquiryEvents,
  listingReports,
  properties,
  propertyCosts,
  supportEvents,
  supportMessages,
  supportTickets,
  userPreferences,
  users,
} from "../src/db/schema";

type DemoAccount = { name: string; email: string; password: string; role: string };

const demoAccounts: readonly DemoAccount[] = [
  { name: "Mira Sharma", email: "seeker@haven.local", password: "HavenSeeker!234", role: "SEEKER" },
  { name: "Arjun Mehta", email: "owner@haven.local", password: "HavenOwner!234", role: "OWNER" },
  { name: "Kabir Singh", email: "agent@haven.local", password: "HavenAgent!234", role: "AGENT" },
  { name: "Rhea Kapoor", email: "support@haven.local", password: "HavenSupport!234", role: "SUPPORT" },
  { name: "Dev Malhotra", email: "admin@haven.local", password: "HavenAdmin!234", role: "ADMIN" },
];

if (process.env.NODE_ENV === "production") {
  throw new Error("Demo seeding is disabled in production.");
}

async function createDemoUser(account: DemoAccount): Promise<string> {
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, account.email)).limit(1);
  if (existing[0]) {
    await db.update(users).set({ role: account.role, emailVerified: true, updatedAt: new Date() }).where(eq(users.id, existing[0].id));
    return existing[0].id;
  }

  const created = await auth.api.signUpEmail({
    body: { name: account.name, email: account.email, password: account.password },
  });
  await db.update(users).set({ role: account.role, emailVerified: true, updatedAt: new Date() }).where(eq(users.id, created.user.id));
  await db.insert(userPreferences).values({ userId: created.user.id }).onConflictDoNothing();
  return created.user.id;
}

const accountsByRole = new Map<string, string>();
for (const account of demoAccounts) accountsByRole.set(account.role, await createDemoUser(account));
const ownerId = accountsByRole.get("OWNER");
const agentId = accountsByRole.get("AGENT");
const seekerId = accountsByRole.get("SEEKER");
const supportId = accountsByRole.get("SUPPORT");
if (!ownerId || !agentId || !seekerId || !supportId) throw new Error("Demo role setup did not complete.");

const now = new Date();
const listingRows = buildDemoListings(ownerId, agentId);

for (const listing of listingRows) {
  await db.insert(properties).values(listing).onConflictDoNothing();
  if (listing.status === "PUBLISHED") {
    const monthly = listing.purpose === "RENT" && Number(listing.id.slice(-3)) % 3 !== 0;
    const deposit = listing.purpose === "RENT" && Number(listing.id.slice(-3)) % 5 !== 0;
    await db.insert(propertyCosts).values([
      { id: `${listing.id}-maintenance`, propertyId: listing.id, category: "Maintenance", amount: monthly ? String(1_000 + ((Number(listing.id.slice(-3)) * 250) % 3_500)) : null, currency: "INR", cadence: "MONTHLY", disclosed: monthly },
      { id: `${listing.id}-deposit`, propertyId: listing.id, category: "Deposit", amount: deposit ? String(Number(listing.price) * 2) : null, currency: "INR", cadence: "ONE_TIME", disclosed: deposit, refundable: deposit ? true : null, disclosure: deposit ? "Refundability is as disclosed in this synthetic listing." : null },
      { id: `${listing.id}-brokerage`, propertyId: listing.id, category: "Brokerage", amount: null, currency: "INR", cadence: "ONE_TIME", disclosed: false },
    ]).onConflictDoNothing();
  }
}

const favoritesAlready = await db.select({ id: favorites.id }).from(favorites).where(eq(favorites.userId, seekerId)).limit(1);
if (!favoritesAlready[0]) {
  await db.insert(favorites).values([
    { id: randomUUID(), userId: seekerId, propertyId: "demo-property-001" },
    { id: randomUUID(), userId: seekerId, propertyId: "demo-property-004" },
  ]).onConflictDoNothing();
}

const inquiryAlready = await db.select({ id: inquiries.id }).from(inquiries).where(eq(inquiries.reference, "HV-2026-DEMO01")).limit(1);
if (!inquiryAlready[0]) {
  const [inquiry] = await db.insert(inquiries).values({
    id: "demo-inquiry-001", reference: "HV-2026-DEMO01", propertyId: "demo-property-001", seekerId, recipientId: ownerId,
    message: "Hello, I would like to know whether a viewing can be arranged this weekend. Please confirm current availability and the disclosed monthly costs.",
    status: "CONTACTED", createdAt: new Date(now.getTime() - 86_400_000), updatedAt: now, lastActivityAt: now,
  }).returning();
  if (inquiry) await db.insert(inquiryEvents).values({ id: "demo-inquiry-event-001", inquiryId: inquiry.id, actorId: ownerId, previousStatus: "SUBMITTED", nextStatus: "CONTACTED", eventType: "STATUS_CHANGE", note: "Demo workflow event.", createdAt: now }).onConflictDoNothing();
}

const ticketAlready = await db.select({ id: supportTickets.id }).from(supportTickets).where(eq(supportTickets.reference, "HN-2026-DEMO01")).limit(1);
if (!ticketAlready[0]) {
  const [ticket] = await db.insert(supportTickets).values({
    id: "demo-ticket-001", reference: "HN-2026-DEMO01", idempotencyKey: "00000000-0000-4000-8000-000000000001",
    requesterId: seekerId, relatedPropertyId: "demo-property-001", assignedAgentId: supportId,
    category: "SEARCH_FILTER", mood: null, subject: "A sample help request", description: "This seeded support conversation is synthetic and exists to demonstrate ticket visibility, replies and status transitions.", status: "IN_PROGRESS", priority: "NORMAL",
  }).returning();
  if (ticket) {
    await db.insert(supportMessages).values({ id: "demo-ticket-message-001", ticketId: ticket.id, actorId: seekerId, body: ticket.description }).onConflictDoNothing();
    await db.insert(supportEvents).values({ id: "demo-ticket-event-001", ticketId: ticket.id, actorId: supportId, previousStatus: "OPEN", nextStatus: "IN_PROGRESS", note: "Assigned to the demo support account.", createdAt: now }).onConflictDoNothing();
  }
}

const reportAlready = await db.select({ id: listingReports.id }).from(listingReports).where(eq(listingReports.id, "demo-report-001")).limit(1);
if (!reportAlready[0]) {
  await db.insert(listingReports).values({ id: "demo-report-001", propertyId: "demo-property-002", reporterId: seekerId, category: "INCORRECT_INFORMATION", description: "Sample staff-only report: please review the synthetic description for completeness.", status: "OPEN", priority: "NORMAL" });
}

console.info(`Seeded ${listingRows.length} synthetic listings and local demonstration accounts.`);
await sqlClient.end({ timeout: 5 });
