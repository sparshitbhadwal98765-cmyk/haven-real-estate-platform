import Link from "next/link";
import { requireRole } from "@/lib/session";
import { getAdminQueues } from "@/lib/queries";
import { AdminNavigation } from "@/components/admin-navigation";
import { AdminListingReviewForm } from "@/components/workflow-controls";

export const dynamic = "force-dynamic";

export default async function AdminListingsPage() {
  await requireRole(["ADMIN"]);
  const { pending } = await getAdminQueues();
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Listing review</span><h1 className="display">Make the review decision clear.</h1><p className="body-copy">Check required facts and disclosed costs. Approval makes the property searchable; returned or rejected records remain hidden.</p></header><AdminNavigation />
    {pending.length ? <div className="list-stack" data-tour="admin-review-queue">{pending.map((property) => <article className="panel" key={property.id}><div className="inline-actions" style={{ justifyContent: "space-between", alignItems: "flex-start" }}><div><span className="status-pill status-amber">Pending review</span><h2 className="subheading" style={{ marginTop: 10 }}>{property.title}</h2><p className="form-note">{property.neighborhood}, {property.city} · {property.propertyType} · {property.purpose === "RENT" ? "Rent" : "Sale"}</p></div><Link className="button secondary small" href={`/manage/properties/${property.id}/edit`}>Review details</Link></div><p className="body-copy">{property.description}</p><p className="form-note">Price: {new Intl.NumberFormat("en-IN", { style: "currency", currency: property.currency, maximumFractionDigits: 0 }).format(Number(property.price))} · Submitted {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(property.updatedAt)}</p><div className="detail-section"><AdminListingReviewForm propertyId={property.id} /></div></article>)}</div> : <div className="empty-state"><h2>Review queue is clear.</h2><p>Submitted drafts will appear here before public search.</p></div>}
  </div>;
}
