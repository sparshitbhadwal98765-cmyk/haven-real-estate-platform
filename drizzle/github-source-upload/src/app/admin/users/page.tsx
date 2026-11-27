import { requireRole } from "@/lib/session";
import { getAdminQueues } from "@/lib/queries";
import { AdminNavigation } from "@/components/admin-navigation";
import { AdminUserRoleForm } from "@/components/workflow-controls";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const user = await requireRole(["ADMIN"]);
  const { users } = await getAdminQueues();
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Access management</span><h1 className="display">Keep account roles deliberate.</h1><p className="body-copy">Role changes modify platform access and are logged. Administrator accounts are protected from change in this workspace.</p></header><AdminNavigation />
    <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Email</th><th>Current role</th><th>Created</th><th>Update role</th></tr></thead><tbody>{users.map((account) => <tr key={account.id}><td>{account.name}{account.id === user.id ? " · You" : ""}</td><td>{account.email}</td><td>{account.role}</td><td>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(account.createdAt)}</td><td>{account.role === "ADMIN" || account.id === user.id ? <span className="form-note">Protected</span> : <AdminUserRoleForm userId={account.id} currentRole={account.role} targetName={account.name} />}</td></tr>)}</tbody></table></div>
  </div>;
}
