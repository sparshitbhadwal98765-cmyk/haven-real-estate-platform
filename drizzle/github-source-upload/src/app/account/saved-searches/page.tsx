import Link from "next/link";
import { ArrowRight, BellRing, Search } from "lucide-react";
import { requireUser } from "@/lib/session";
import { getSavedSearches } from "@/lib/queries";
import { AccountNavigation } from "@/components/account-navigation";
import { DeleteSavedSearchButton } from "@/components/account-actions";

export const dynamic = "force-dynamic";

function searchHref(filters: Record<string, string | number | boolean | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== "") params.set(key, String(value));
  return `/properties?${params.toString()}`;
}

export default async function SavedSearchesPage() {
  const user = await requireUser();
  const searches = await getSavedSearches(user.id);
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Saved searches</span><h1 className="display">Return to a search in one step.</h1><p className="body-copy">Saved searches keep the filters you chose. Alerts are off unless you explicitly enable them.</p></header><AccountNavigation />
    {searches.length ? <div className="panel list-stack">{searches.map((search) => <article className="list-row" key={search.id}>
      <div><h2>{search.name}</h2><p>{Object.entries(search.filters).filter(([, value]) => value !== undefined && value !== "").map(([key, value]) => `${key}: ${value}`).join(" · ") || "All properties"}</p><p className="inline-actions" style={{ marginTop: 7 }}><BellRing size={12} />{search.alertEnabled ? "Alerts enabled" : "Alerts off"} · Updated {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(search.updatedAt)}</p></div>
      <div className="dashboard-actions"><Link className="button secondary small" href={searchHref(search.filters)}>Open search <ArrowRight size={13} /></Link><DeleteSavedSearchButton id={search.id} name={search.name} /></div>
    </article>)}</div> : <div className="empty-state"><Search size={20} color="var(--forest)" /><h2 className="display" style={{ fontSize: 31 }}>Save a search for later.</h2><p>On the results page, save filters that are useful to you. Alerts are not sent by default.</p><Link className="button" href="/properties">Explore search <ArrowRight size={14} /></Link></div>}
  </div>;
}
