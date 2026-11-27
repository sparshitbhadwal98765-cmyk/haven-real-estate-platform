"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { searchSchema } from "@/domain/search";
import type { ActionState } from "@/domain/action-state";
import { canTransitionListing, canTransitionTicket, inquirySchema, listingSchema, reportSchema, ticketSchema } from "@/domain/workflows";
import { appConfig, isRole, type Role } from "@/config";
import {
  auditLogs,
  favorites,
  inquiries,
  inquiryEvents,
  listingReports,
  properties,
  propertyCosts,
  savedSearches,
  supportEvents,
  supportMessages,
  supportTickets,
  userPreferences,
  users,
} from "@/db/schema";

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const role = isRole(session.user.role) ? session.user.role : "SEEKER";
  return { ...session.user, role };
}

function formString(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function listingFormData(formData: FormData) {
  return {
    title: formString(formData, "title"),
    description: formString(formData, "description"),
    purpose: formString(formData, "purpose"),
    propertyType: formString(formData, "propertyType"),
    city: formString(formData, "city"),
    neighborhood: formString(formData, "neighborhood"),
    address: formString(formData, "address"),
    price: formString(formData, "price"),
    bedrooms: formString(formData, "bedrooms"),
    bathrooms: formString(formData, "bathrooms"),
    area: formString(formData, "area"),
    areaUnit: formString(formData, "areaUnit"),
    amenities: formData.getAll("amenities").filter((value): value is string => typeof value === "string"),
    monthlyMaintenance: formString(formData, "monthlyMaintenance"),
    oneTimeDeposit: formString(formData, "oneTimeDeposit"),
  };
}

function toSlug(value: string) {
  const base = value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 72);
  return base || "haven-listing";
}

async function writeAudit(actorId: string, action: string, targetType: string, targetId: string, metadata: Record<string, string | number | boolean | null> = {}) {
  await db.insert(auditLogs).values({
    id: randomUUID(), actorId, action, targetType, targetId, outcome: "SUCCESS", requestId: randomUUID(), metadata,
  });
}

export async function signUpAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const name = formString(formData, "name").trim();
  const email = formString(formData, "email").trim().toLowerCase();
  const password = formString(formData, "password");
  const accountType = formString(formData, "accountType");
  if (name.length < 2 || name.length > 80) return { ok: false, message: "Enter a name between 2 and 80 characters." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { ok: false, message: "Enter a valid email address." };
  if (password.length < 12 || password.length > 128) return { ok: false, message: "Use a password with at least 12 characters." };
  if (accountType !== "SEEKER" && accountType !== "OWNER") return { ok: false, message: "Choose an account type." };
  const requestHeaders = await headers();
  const address = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await consumeRateLimit(`signup:${address}`, 6, 3600))) return { ok: false, message: "Too many attempts. Wait a little and try again." };
  try {
    const result = await auth.api.signUpEmail({
      headers: requestHeaders,
      body: { name, email, password },
    });
    const role = accountType === "OWNER" ? "OWNER" : "SEEKER";
    await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, result.user.id));
    await db.insert(userPreferences).values({ userId: result.user.id, preferredCurrency: appConfig.currency }).onConflictDoNothing();
    revalidatePath("/");
    return { ok: true, message: "Your account is ready. Email delivery depends on provider setup." };
  } catch {
    return { ok: false, message: "We could not create the account. Check the details or sign in if you already registered." };
  }
}

export async function setFavoriteAction(propertyId: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to save a property and sync it to your account." };
  if (propertyId.length > 100 || !(await consumeRateLimit(`favorite:${user.id}`, 60, 60))) return { ok: false, message: "Please wait a moment before changing more saved homes." };
  const [property] = await db.select({ id: properties.id }).from(properties).where(and(eq(properties.id, propertyId), eq(properties.status, "PUBLISHED"))).limit(1);
  if (!property) return { ok: false, message: "This property is no longer available." };
  const [existing] = await db.select({ id: favorites.id }).from(favorites).where(and(eq(favorites.userId, user.id), eq(favorites.propertyId, propertyId))).limit(1);
  let saved = false;
  if (existing) {
    await db.delete(favorites).where(eq(favorites.id, existing.id));
  } else {
    await db.insert(favorites).values({ id: randomUUID(), userId: user.id, propertyId }).onConflictDoNothing();
    saved = true;
  }
  revalidatePath("/account/favorites");
  return { ok: true, saved, message: saved ? "Property saved" : "Property removed from your saved homes" };
}

export async function saveSearchAction(name: string, filtersJson: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to save this search." };
  let raw: unknown;
  try { raw = JSON.parse(filtersJson) as unknown; } catch { return { ok: false, message: "This search could not be saved. Reapply the filters and try again." }; }
  const filters = searchSchema.safeParse(raw);
  const normalizedName = name.trim().slice(0, 60) || "My property search";
  if (!filters.success) return { ok: false, message: "Some search filters are invalid. Update them and try again." };
  await db.insert(savedSearches).values({ id: randomUUID(), userId: user.id, name: normalizedName, filters: filters.data })
    .onConflictDoUpdate({ target: [savedSearches.userId, savedSearches.name], set: { filters: filters.data, updatedAt: new Date() } });
  revalidatePath("/account/saved-searches");
  return { ok: true, message: "Search saved to your account." };
}

export async function deleteSavedSearchAction(id: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to manage saved searches." };
  await db.delete(savedSearches).where(and(eq(savedSearches.id, id), eq(savedSearches.userId, user.id)));
  revalidatePath("/account/saved-searches");
  return { ok: true, message: "Saved search removed." };
}

export async function createInquiryAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to send an inquiry." };
  const parsed = inquirySchema.safeParse({ propertyId: formString(formData, "propertyId"), message: formString(formData, "message") });
  if (!parsed.success) return { ok: false, message: "Add a message of at least 15 characters." };
  if (!(await consumeRateLimit(`inquiry:${user.id}`, 5, 3600))) return { ok: false, message: "You have reached the inquiry limit for now. Try again later." };
  const [property] = await db.select().from(properties).where(and(eq(properties.id, parsed.data.propertyId), eq(properties.status, "PUBLISHED"))).limit(1);
  if (!property) return { ok: false, message: "This listing is no longer available for inquiries." };
  const [existing] = await db.select().from(inquiries).where(and(eq(inquiries.propertyId, property.id), eq(inquiries.seekerId, user.id))).limit(1);
  if (existing) return { ok: true, reference: existing.reference, message: "You already have an inquiry for this listing. Follow its latest status in My inquiries." };
  const id = randomUUID();
  const reference = `HV-${new Date().getFullYear()}-${id.slice(0, 6).toUpperCase()}`;
  const recipientId = property.assignedAgentId ?? property.createdBy;
  await db.transaction(async (tx) => {
    await tx.insert(inquiries).values({ id, reference, propertyId: property.id, seekerId: user.id, recipientId, message: parsed.data.message, status: "SUBMITTED" });
    await tx.insert(inquiryEvents).values({ id: randomUUID(), inquiryId: id, actorId: user.id, nextStatus: "SUBMITTED", eventType: "CREATED", note: "Inquiry submitted.", createdAt: new Date() });
  });
  revalidatePath("/account/inquiries");
  revalidatePath("/manage/inquiries");
  return { ok: true, reference, message: "Your inquiry has been sent and saved." };
}

export async function updateInquiryStatusAction(inquiryId: string, nextStatus: string, viewingAtISO: string, timeZone: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to manage inquiries." };
  const [row] = await db.select({ inquiry: inquiries, property: properties }).from(inquiries)
    .innerJoin(properties, eq(inquiries.propertyId, properties.id)).where(eq(inquiries.id, inquiryId)).limit(1);
  if (!row) return { ok: false, message: "This inquiry could not be found." };
  const allowed = user.role === "ADMIN" || row.inquiry.recipientId === user.id || row.property.createdBy === user.id || row.property.assignedAgentId === user.id;
  if (!allowed) return { ok: false, message: "You do not have access to this inquiry." };
  const transitions: Record<string, readonly string[]> = {
    SUBMITTED: ["VIEWED", "CONTACTED", "RESOLVED"],
    VIEWED: ["CONTACTED", "VIEWING_SCHEDULED", "RESOLVED"],
    CONTACTED: ["VIEWING_SCHEDULED", "RESOLVED"],
    VIEWING_SCHEDULED: ["CONTACTED", "RESOLVED"],
    RESOLVED: [],
  };
  if (!transitions[row.inquiry.status]?.includes(nextStatus)) return { ok: false, message: "That inquiry status transition is not allowed." };
  let preferredViewingAt: Date | null = row.inquiry.preferredViewingAt;
  let viewingTimeZone = row.inquiry.viewingTimeZone;
  if (nextStatus === "VIEWING_SCHEDULED") {
    const parsedDate = new Date(viewingAtISO);
    if (!viewingAtISO || Number.isNaN(parsedDate.getTime())) return { ok: false, message: "Choose a valid viewing date and time." };
    preferredViewingAt = parsedDate;
    viewingTimeZone = timeZone.trim().slice(0, 80) || "UTC";
  }
  await db.transaction(async (tx) => {
    await tx.update(inquiries).set({ status: nextStatus, preferredViewingAt, viewingTimeZone, updatedAt: new Date(), lastActivityAt: new Date() }).where(eq(inquiries.id, inquiryId));
    await tx.insert(inquiryEvents).values({ id: randomUUID(), inquiryId, actorId: user.id, previousStatus: row.inquiry.status, nextStatus, eventType: nextStatus === "VIEWING_SCHEDULED" ? "VIEWING_SCHEDULED" : "STATUS_CHANGE", note: null, createdAt: new Date() });
  });
  await writeAudit(user.id, "INQUIRY_STATUS_CHANGED", "inquiry", inquiryId, { from: row.inquiry.status, to: nextStatus });
  revalidatePath("/manage/inquiries");
  revalidatePath("/account/inquiries");
  return { ok: true, message: `Inquiry status updated to ${nextStatus.replaceAll("_", " ").toLowerCase()}.` };
}

export async function createListingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const user = await currentUser();
  if (!user || !["OWNER", "AGENT", "ADMIN"].includes(user.role)) return { ok: false, message: "An owner or agent account is required to create a listing." };
  const parsed = listingSchema.safeParse(listingFormData(formData));
  if (!parsed.success) return { ok: false, message: "Review the required details and correct any invalid values. Your entries are still here." };
  const data = parsed.data;
  const id = randomUUID();
  const slug = `${toSlug(data.title)}-${id.slice(0, 8)}`;
  await db.transaction(async (tx) => {
    await tx.insert(properties).values({
      id, slug, createdBy: user.id, assignedAgentId: user.role === "AGENT" ? user.id : null,
      title: data.title, description: data.description, purpose: data.purpose, propertyType: data.propertyType,
      status: "DRAFT", city: data.city, neighborhood: data.neighborhood, address: data.address,
      price: String(data.price), currency: appConfig.currency, bedrooms: data.bedrooms, bathrooms: data.bathrooms,
      area: String(data.area), areaUnit: data.areaUnit, amenities: data.amenities,
      coverImage: "/images/architecture-04.svg", imageAlt: "Original architectural illustration for a Haven listing draft", isDemo: false,
    });
    await tx.insert(propertyCosts).values([
      { id: randomUUID(), propertyId: id, category: "Maintenance", amount: data.monthlyMaintenance === undefined ? null : String(data.monthlyMaintenance), currency: appConfig.currency, cadence: "MONTHLY", disclosed: data.monthlyMaintenance !== undefined },
      { id: randomUUID(), propertyId: id, category: "Deposit", amount: data.oneTimeDeposit === undefined ? null : String(data.oneTimeDeposit), currency: appConfig.currency, cadence: "ONE_TIME", disclosed: data.oneTimeDeposit !== undefined, refundable: null },
      { id: randomUUID(), propertyId: id, category: "Brokerage", amount: null, currency: appConfig.currency, cadence: "ONE_TIME", disclosed: false },
    ]);
  });
  revalidatePath("/manage");
  redirect(`/manage/properties/${id}/edit?created=1`);
}

export async function updateListingAction(id: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  const [existing] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  if (!existing || (existing.createdBy !== user.id && existing.assignedAgentId !== user.id && user.role !== "ADMIN")) redirect("/forbidden");
  const parsed = listingSchema.safeParse(listingFormData(formData));
  if (!parsed.success) return { ok: false, message: "Review the required details and correct any invalid values. Your entries are still here." };
  const data = parsed.data;
  await db.transaction(async (tx) => {
    await tx.update(properties).set({
      title: data.title, description: data.description, purpose: data.purpose, propertyType: data.propertyType,
      city: data.city, neighborhood: data.neighborhood, address: data.address, price: String(data.price),
      bedrooms: data.bedrooms, bathrooms: data.bathrooms, area: String(data.area), areaUnit: data.areaUnit,
      amenities: data.amenities, status: existing.status === "PUBLISHED" ? "PENDING_REVIEW" : existing.status, updatedAt: new Date(),
    }).where(eq(properties.id, id));
    await tx.delete(propertyCosts).where(eq(propertyCosts.propertyId, id));
    await tx.insert(propertyCosts).values([
      { id: randomUUID(), propertyId: id, category: "Maintenance", amount: data.monthlyMaintenance === undefined ? null : String(data.monthlyMaintenance), currency: existing.currency, cadence: "MONTHLY", disclosed: data.monthlyMaintenance !== undefined },
      { id: randomUUID(), propertyId: id, category: "Deposit", amount: data.oneTimeDeposit === undefined ? null : String(data.oneTimeDeposit), currency: existing.currency, cadence: "ONE_TIME", disclosed: data.oneTimeDeposit !== undefined, refundable: null },
      { id: randomUUID(), propertyId: id, category: "Brokerage", amount: null, currency: existing.currency, cadence: "ONE_TIME", disclosed: false },
    ]);
  });
  revalidatePath("/manage/properties");
  revalidatePath(`/properties/${existing.slug}`);
  redirect("/manage/properties?updated=1");
}

export async function setListingStatusAction(id: string, nextStatus: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to manage listings." };
  const [property] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  if (!property || (property.createdBy !== user.id && property.assignedAgentId !== user.id && user.role !== "ADMIN")) return { ok: false, message: "You do not have access to this listing." };
  if (!canTransitionListing(property.status, nextStatus) || (nextStatus === "PUBLISHED" && property.status !== "PAUSED")) return { ok: false, message: "That listing status change is not allowed here." };
  await db.update(properties).set({ status: nextStatus, updatedAt: new Date() }).where(eq(properties.id, id));
  await writeAudit(user.id, "PROPERTY_STATUS_CHANGED", "property", id, { from: property.status, to: nextStatus });
  revalidatePath("/manage");
  revalidatePath("/manage/properties");
  return { ok: true, message: `Listing status changed to ${nextStatus.replaceAll("_", " ").toLowerCase()}.` };
}

export async function confirmAvailabilityAction(id: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to confirm availability." };
  const [property] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  if (!property || (property.createdBy !== user.id && property.assignedAgentId !== user.id)) return { ok: false, message: "You do not have access to this listing." };
  if (property.status !== "PUBLISHED" && property.status !== "PAUSED") return { ok: false, message: "Only active listings can be reconfirmed." };
  await db.update(properties).set({ lastAvailabilityConfirmedAt: new Date(), updatedAt: new Date() }).where(eq(properties.id, id));
  await writeAudit(user.id, "AVAILABILITY_RECONFIRMED", "property", id);
  revalidatePath("/manage");
  revalidatePath("/manage/properties");
  revalidatePath(`/properties/${property.slug}`);
  return { ok: true, message: "Availability confirmation date updated." };
}

export async function adminReviewListingAction(id: string, status: string, reason: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user || user.role !== "ADMIN") return { ok: false, message: "Administrator access is required." };
  const normalizedReason = reason.trim().slice(0, 800);
  if (!["PUBLISHED", "REQUIRES_CHANGES", "REJECTED"].includes(status)) return { ok: false, message: "Choose a valid review action." };
  if (status !== "PUBLISHED" && normalizedReason.length < 12) return { ok: false, message: "Add a specific reason before returning or rejecting this listing." };
  const [property] = await db.select().from(properties).where(and(eq(properties.id, id), eq(properties.status, "PENDING_REVIEW"))).limit(1);
  if (!property) return { ok: false, message: "This listing is no longer waiting for review." };
  await db.update(properties).set({ status, publishedAt: status === "PUBLISHED" ? new Date() : null, updatedAt: new Date() }).where(eq(properties.id, id));
  await writeAudit(user.id, `LISTING_${status}`, "property", id, { reason: normalizedReason || null });
  revalidatePath("/admin");
  revalidatePath("/admin/listings");
  revalidatePath("/properties");
  return { ok: true, message: status === "PUBLISHED" ? "Listing published after review." : "Review decision recorded." };
}

export async function createReportAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = reportSchema.safeParse({ propertyId: formString(formData, "propertyId"), category: formString(formData, "category"), description: formString(formData, "description") });
  if (!parsed.success) return { ok: false, message: "Choose a report reason and add at least 12 characters of detail." };
  const [property] = await db.select({ id: properties.id }).from(properties).where(and(eq(properties.id, parsed.data.propertyId), eq(properties.status, "PUBLISHED"))).limit(1);
  if (!property) return { ok: false, message: "This listing cannot be reported because it is no longer public." };
  const user = await currentUser();
  const address = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await consumeRateLimit(`report:${user?.id ?? address}`, 5, 3600))) return { ok: false, message: "Too many reports were submitted recently. Try again later." };
  const highPriority = parsed.data.category === "SUSPICIOUS_ACTIVITY";
  await db.insert(listingReports).values({ id: randomUUID(), propertyId: property.id, reporterId: user?.id ?? null, category: parsed.data.category, description: parsed.data.description, priority: highPriority ? "HIGH" : "NORMAL" });
  revalidatePath("/admin/reports");
  return { ok: true, message: "Your report was sent to the review queue." };
}

export async function adminUpdateReportAction(id: string, status: string, outcome: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user || user.role !== "ADMIN") return { ok: false, message: "Administrator access is required." };
  if (!["IN_REVIEW", "RESOLVED", "CLOSED"].includes(status)) return { ok: false, message: "Choose a valid report status." };
  const detail = outcome.trim().slice(0, 600);
  if (detail.length < 8) return { ok: false, message: "Add a short review note." };
  const [report] = await db.select().from(listingReports).where(eq(listingReports.id, id)).limit(1);
  if (!report) return { ok: false, message: "This report could not be found." };
  await db.update(listingReports).set({ status, outcome: detail, assignedReviewerId: user.id, updatedAt: new Date() }).where(eq(listingReports.id, id));
  await writeAudit(user.id, "LISTING_REPORT_UPDATED", "report", id, { status });
  revalidatePath("/admin/reports");
  return { ok: true, message: "Report review updated." };
}

export async function createSupportTicketAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to create and follow a support ticket." };
  const parsed = ticketSchema.safeParse({
    category: formString(formData, "category"), mood: formString(formData, "mood") || undefined,
    subject: formString(formData, "subject"), description: formString(formData, "description"),
    relatedPropertyId: formString(formData, "relatedPropertyId") || undefined, idempotencyKey: formString(formData, "idempotencyKey"),
  });
  if (!parsed.success) return { ok: false, message: "Review the category, subject and description, then try again." };
  if (!(await consumeRateLimit(`support:${user.id}`, 5, 3600))) return { ok: false, message: "You have reached the ticket limit for now. Try again later." };
  let relatedPropertyId: string | null = null;
  if (parsed.data.relatedPropertyId) {
    const [property] = await db.select({ id: properties.id }).from(properties).where(and(eq(properties.id, parsed.data.relatedPropertyId), eq(properties.status, "PUBLISHED"))).limit(1);
    if (!property) return { ok: false, message: "The related listing is no longer public. Remove it and try again." };
    relatedPropertyId = property.id;
  }
  const id = randomUUID();
  const reference = `HN-${new Date().getFullYear()}-${id.slice(0, 6).toUpperCase()}`;
  const highPriority = parsed.data.category === "SUSPICIOUS_LISTING" || parsed.data.category === "PRIVACY_DATA";
  const [created] = await db.insert(supportTickets).values({
    id, reference, idempotencyKey: parsed.data.idempotencyKey, requesterId: user.id, relatedPropertyId,
    category: parsed.data.category, mood: parsed.data.mood ?? null, subject: parsed.data.subject, description: parsed.data.description,
    priority: highPriority ? "HIGH" : "NORMAL", status: "OPEN",
  }).onConflictDoNothing().returning();
  if (!created) {
    const [existing] = await db.select().from(supportTickets).where(eq(supportTickets.idempotencyKey, parsed.data.idempotencyKey)).limit(1);
    if (existing && existing.requesterId === user.id) return { ok: true, reference: existing.reference, message: "This request was already saved. Follow its status in Support." };
    return { ok: false, message: "We could not create the ticket. Your text is still here. Try again." };
  }
  await db.transaction(async (tx) => {
    await tx.insert(supportMessages).values({ id: randomUUID(), ticketId: id, actorId: user.id, body: parsed.data.description });
    await tx.insert(supportEvents).values({ id: randomUUID(), ticketId: id, actorId: user.id, nextStatus: "OPEN", note: "Ticket created.", createdAt: new Date() });
  });
  revalidatePath("/support");
  return { ok: true, reference, message: "Ticket created. You can follow its progress in Support." };
}

export async function replyToSupportTicketAction(ticketId: string, body: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to reply to this ticket." };
  const message = body.trim();
  if (message.length < 3 || message.length > 4_000) return { ok: false, message: "Write a reply between 3 and 4,000 characters." };
  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);
  if (!ticket) return { ok: false, message: "This ticket could not be found." };
  const isStaff = user.role === "ADMIN" || (user.role === "SUPPORT" && (!ticket.assignedAgentId || ticket.assignedAgentId === user.id));
  if (ticket.requesterId !== user.id && !isStaff) return { ok: false, message: "You do not have access to this ticket." };
  if (ticket.status === "CLOSED") return { ok: false, message: "This ticket is closed. Create a new ticket if you need more help." };
  const nextStatus = isStaff ? "WAITING_ON_USER" : "WAITING_ON_SUPPORT";
  await db.transaction(async (tx) => {
    await tx.insert(supportMessages).values({ id: randomUUID(), ticketId, actorId: user.id, body: message });
    if (ticket.status !== nextStatus) {
      await tx.update(supportTickets).set({ status: nextStatus, assignedAgentId: isStaff && user.role === "SUPPORT" ? user.id : ticket.assignedAgentId, updatedAt: new Date() }).where(eq(supportTickets.id, ticketId));
      await tx.insert(supportEvents).values({ id: randomUUID(), ticketId, actorId: user.id, previousStatus: ticket.status, nextStatus, note: "Reply added.", createdAt: new Date() });
    }
  });
  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/support/inbox");
  return { ok: true, message: "Reply added." };
}

export async function updateSupportTicketStatusAction(ticketId: string, nextStatus: string, note: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "SUPPORT")) return { ok: false, message: "Support staff access is required." };
  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);
  if (!ticket || (user.role === "SUPPORT" && ticket.assignedAgentId && ticket.assignedAgentId !== user.id)) return { ok: false, message: "You are not assigned to this ticket." };
  if (!canTransitionTicket(ticket.status, nextStatus)) return { ok: false, message: "That ticket status transition is not allowed." };
  const cleanNote = note.trim().slice(0, 500);
  await db.transaction(async (tx) => {
    await tx.update(supportTickets).set({ status: nextStatus, assignedAgentId: ticket.assignedAgentId ?? (user.role === "SUPPORT" ? user.id : null), updatedAt: new Date() }).where(eq(supportTickets.id, ticketId));
    await tx.insert(supportEvents).values({ id: randomUUID(), ticketId, actorId: user.id, previousStatus: ticket.status, nextStatus, note: cleanNote || null, createdAt: new Date() });
  });
  await writeAudit(user.id, "SUPPORT_TICKET_STATUS_CHANGED", "support_ticket", ticketId, { from: ticket.status, to: nextStatus });
  revalidatePath("/support/inbox");
  revalidatePath(`/support/${ticketId}`);
  return { ok: true, message: "Ticket status updated." };
}

export async function updateProfileAction(name: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to update your profile." };
  const clean = name.trim();
  if (clean.length < 2 || clean.length > 80) return { ok: false, message: "Enter a name between 2 and 80 characters." };
  await db.update(users).set({ name: clean, updatedAt: new Date() }).where(eq(users.id, user.id));
  revalidatePath("/account/profile");
  revalidatePath("/");
  return { ok: true, message: "Profile updated." };
}

export async function updatePreferencesAction(input: { preferredCity: string; soundEnabled: boolean; reducedMotion: boolean; notificationEmail: boolean }): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to update your preferences." };
  const preferredCity = input.preferredCity.trim().slice(0, 80);
  await db.insert(userPreferences).values({ userId: user.id, preferredCity, soundEnabled: input.soundEnabled, reducedMotion: input.reducedMotion, notificationEmail: input.notificationEmail, preferredCurrency: appConfig.currency })
    .onConflictDoUpdate({ target: userPreferences.userId, set: { preferredCity, soundEnabled: input.soundEnabled, reducedMotion: input.reducedMotion, notificationEmail: input.notificationEmail, updatedAt: new Date() } });
  revalidatePath("/account/settings");
  return { ok: true, message: "Your preferences were saved." };
}

export async function adminUpdateUserRoleAction(targetUserId: string, nextRole: Role, confirmation: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user || user.role !== "ADMIN") return { ok: false, message: "Administrator access is required." };
  if (!["SEEKER", "OWNER", "AGENT", "SUPPORT"].includes(nextRole)) return { ok: false, message: "That role cannot be assigned from this form." };
  if (confirmation !== "CONFIRM") return { ok: false, message: "Confirm the role change before continuing." };
  const [target] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
  if (!target || target.id === user.id || target.role === "ADMIN") return { ok: false, message: "This account cannot be changed from this screen." };
  await db.update(users).set({ role: nextRole, updatedAt: new Date() }).where(eq(users.id, targetUserId));
  await writeAudit(user.id, "USER_ROLE_CHANGED", "user", targetUserId, { from: target.role, to: nextRole });
  revalidatePath("/admin/users");
  return { ok: true, message: "Account role updated." };
}

export async function deleteOwnAccountAction(confirmation: string): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Sign in to manage your account." };
  if (confirmation !== "DELETE") return { ok: false, message: "Confirm account deletion to continue." };
  return { ok: false, message: "Account deletion needs a verified data-retention workflow; contact support for a privacy request." };
}

