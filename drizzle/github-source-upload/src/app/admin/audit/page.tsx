import { requireRole } from "@/lib/session";
import { getAdminQueues } from "@/lib/queries";
import { AdminNavigation } from "@/components/admin-navigation";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  await requireRole(["ADMIN"]);
  const { audit } = await getAdminQueues();
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Audit records</span><h1 className="display">A history of sensitive actions.</h1><p className="body-copy">Recent access and workflow decisions include the actor, target, outcome and time. Private inquiry and support message bodies are not copied into the audit trail.</p></header><AdminNavigation />
    {audit.length ? <div className="data-table-wrap" data-tour="admin-audit"><table className="data-table"><thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Outcome</th><th>Request ID</th><th>Time</th></tr></thead><tbody>{audit.map(({ log, actor }) => <tr key={log.id}><td><strong>{log.action.replaceAll("_", " ")}</strong></td><td>{actor?.name ?? "System"}</td><td>{log.targetType} · {log.targetId}</td><td>{log.outcome}</td><td>{log.requestId}</td><td>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(log.createdAt)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><h2>No audit records yet.</h2><p>Reviewed listings and other sensitive workflow changes will be recorded here.</p></div>}
  </div>;
}
