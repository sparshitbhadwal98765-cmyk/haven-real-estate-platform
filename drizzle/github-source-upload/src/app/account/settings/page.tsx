import Link from "next/link";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { userPreferences } from "@/db/schema";
import { eq } from "drizzle-orm";
import { AccountNavigation } from "@/components/account-navigation";
import { AccountSettingsForm } from "@/components/auth-forms";

export const dynamic = "force-dynamic";

export default async function AccountSettingsPage() {
  const user = await requireUser();
  const [preferences] = await db.select().from(userPreferences).where(eq(userPreferences.userId, user.id)).limit(1);
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Your preferences</span><h1 className="display">Make Haven feel like yours.</h1><p className="body-copy">Sound is off by default. Motion can be reduced. Notification choices stay in your profile.</p></header><AccountNavigation /><section className="panel" style={{ maxWidth: 760 }}><h2 className="subheading">Search and interaction</h2><AccountSettingsForm initial={{ preferredCity: preferences?.preferredCity ?? "", soundEnabled: preferences?.soundEnabled ?? false, reducedMotion: preferences?.reducedMotion ?? false, notificationEmail: preferences?.notificationEmail ?? false }} /></section><section className="page-section compact"><span className="eyebrow">Privacy and data</span><h2 className="subheading" style={{ marginTop: 8 }}>Need access, correction or deletion?</h2><p className="body-copy">Use a Privacy or data request support ticket. Account deletion is not automated until retention rules are defined.</p><Link className="button secondary" href="/support">Create a privacy request</Link></section></div>;
}
