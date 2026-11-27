import { eq } from "drizzle-orm";
import { db, sqlClient } from "../src/lib/db";
import { properties, propertyCosts, users } from "../src/db/schema";
import { buildDemoListings } from "./demo-listings";

const publisherId = "haven-public-demo-publisher";
const publisherEmail = "public-demo-publisher@haven.invalid";

try {
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.id, publisherId)).limit(1);
  if (!existing[0]) {
    await db.insert(users).values({
      id: publisherId,
      name: "Haven Demo Listings",
      email: publisherEmail,
      emailVerified: true,
      role: "OWNER",
    });
  }

  const listings = buildDemoListings(publisherId, null).filter((listing) => listing.status === "PUBLISHED");
  for (const listing of listings) {
    await db.insert(properties).values(listing).onConflictDoNothing();
    const id = Number(listing.id.slice(-3));
    const monthly = listing.purpose === "RENT" && id % 3 !== 0;
    const deposit = listing.purpose === "RENT" && id % 5 !== 0;
    await db.insert(propertyCosts).values([
      { id: `${listing.id}-maintenance`, propertyId: listing.id, category: "Maintenance", amount: monthly ? String(1_000 + ((id * 250) % 3_500)) : null, currency: "INR", cadence: "MONTHLY", disclosed: monthly },
      { id: `${listing.id}-deposit`, propertyId: listing.id, category: "Deposit", amount: deposit ? String(Number(listing.price) * 2) : null, currency: "INR", cadence: "ONE_TIME", disclosed: deposit, refundable: deposit ? true : null, disclosure: deposit ? "Refundability is as disclosed in this synthetic listing." : null },
      { id: `${listing.id}-brokerage`, propertyId: listing.id, category: "Brokerage", amount: null, currency: "INR", cadence: "ONE_TIME", disclosed: false },
    ]).onConflictDoNothing();
  }

  console.info(`Seeded ${listings.length} public synthetic listings without demo login accounts.`);
} finally {
  await sqlClient.end({ timeout: 5 });
}
