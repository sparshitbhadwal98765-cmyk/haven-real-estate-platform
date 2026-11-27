import Link from "next/link";
import { ArrowRight, UserRound } from "lucide-react";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { userPreferences } from "@/db/schema";
import { eq } from "drizzle-orm";
import { AccountNavigation } from "@/components/account-navigation";
import { ProfileForm } from "@/components/auth-forms";

export const dynamic = "force-dynamic";

export default async function AccountProfilePage() {
  const user = await requireUser();
  const [preferences] = await db.select().from(userPreferences).where(eq(userPreferences.userId, user.id)).limit(1);
  return <div className="shell">
    <header className="page-heading" data-tour="account-summary"><span className="eyebrow">Your Haven</span><h1 className="display">A home for your search.</h1><p className="body-copy">Your account records stay scoped to you. Staff access is limited by an assigned support or operational role.</p></header>
    <AccountNavigation />
    <div className="detail-grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(250px,.65fr)" }}>
      <section className="panel"><h2 className="subheading">Profile details</h2><ProfileForm name={user.name} email={user.email} /></section>
      <aside className="soft-panel"><span className="eyebrow">Account type</span><h2 className="subheading" style={{ marginTop: 10 }}>{user.role.toLowerCase()}</h2><p className="form-note">Your role controls which management tools are available. Administrator and support permissions are assigned by an authorized administrator.</p><hr className="hr" /><span className="eyebrow">Your preferences</span><p className="form-note">{preferences?.preferredCity || "No preferred city saved"} · {preferences?.preferredCurrency ?? "INR"}</p><Link className="text-link inline-actions" href="/account/settings" style={{ marginTop: 14, fontSize: 12 }}>Review settings <ArrowRight size={13} /></Link></aside>
    </div>
    <section className="page-section compact"><div className="section-heading"><div><span className="eyebrow">Keep going</span><h2>Pick up where you left off.</h2></div></div><div className="inline-actions"><Link className="button" href="/account/favorites"><UserRound size={14} />Open saved homes</Link><Link className="button secondary" href="/account/inquiries">Follow inquiries <ArrowRight size={14} /></Link></div></section>
  </div>;
}
