import Link from "next/link";
import { requireRole } from "@/lib/session";
import { getAdminQueues } from "@/lib/queries";
import { AdminNavigation } from "@/components/admin-navigation";
import { AdminReportReviewForm } from "@/components/workflow-controls";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  await requireRole(["ADMIN"]);
  const { reports } = await getAdminQueues();
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Listing reports</span><h1 className="display">Review reports with care.</h1><p className="body-copy">Report text is user-submitted and may be incomplete. Record a clear outcome and keep the listing’s current review status visible.</p></header><AdminNavigation />
    {reports.length ? <div className="list-stack">{reports.map(({ report, property }) => <article className="panel" key={report.id}><div className="inline-actions" style={{ justifyContent: "space-between" }}><span className={`status-pill ${report.status === "OPEN" ? "status-amber" : "status-gray"}`}>{report.status.replaceAll("_", " ")}</span><span className="status-pill">{report.priority} priority</span></div><h2 className="subheading" style={{ marginTop: 12 }}>{report.category.replaceAll("_", " ")}</h2><p className="body-copy">{report.description}</p><p className="form-note">Listing: <Link className="text-link" href={`/properties/${property.slug}`}>{property.title}</Link> · Received {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(report.createdAt)}</p>{report.outcome && <p className="notice">Previous outcome: {report.outcome}</p>}<div className="detail-section"><AdminReportReviewForm reportId={report.id} /></div></article>)}</div> : <div className="empty-state"><h2>No reports yet.</h2><p>Reports submitted from published listing pages appear here.</p></div>}
  </div>;
}
