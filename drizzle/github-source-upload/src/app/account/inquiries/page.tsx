import Link from "next/link";
import { ArrowRight, CalendarDays, MessageCircle, MessageSquareText } from "lucide-react";
import { requireUser } from "@/lib/session";
import { getInquiryEvents, getSeekerInquiries } from "@/lib/queries";
import { AccountNavigation } from "@/components/account-navigation";

export const dynamic = "force-dynamic";

function statusClass(status: string) {
  if (status === "RESOLVED") return "status-pill status-gray";
  if (status === "VIEWING_SCHEDULED") return "status-pill status-green";
  if (status === "SUBMITTED") return "status-pill status-amber";
  return "status-pill";
}

export default async function MyInquiriesPage() {
  const user = await requireUser();
  const inquiries = await getSeekerInquiries(user.id);
  const events = await getInquiryEvents(inquiries.map(({ inquiry }) => inquiry.id));
  const grouped = new Map<string, typeof events>();
  for (const event of events) grouped.set(event.inquiryId, [...(grouped.get(event.inquiryId) ?? []), event]);
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Your conversations</span><h1 className="display">Keep the next step in view.</h1><p className="body-copy">Inquiry references, status changes and agreed viewing times live together here.</p></header><AccountNavigation />
    {inquiries.length ? <div className="list-stack">{inquiries.map(({ inquiry, property }) => <article className="panel" key={inquiry.id}>
      <div className="inline-actions" style={{ justifyContent: "space-between" }}><div><span className={statusClass(inquiry.status)}>{inquiry.status.replaceAll("_", " ")}</span><h2 className="subheading" style={{ marginTop: 9 }}><Link className="text-link" href={`/properties/${property.slug}`}>{property.title}</Link></h2><p className="form-note">{property.neighborhood}, {property.city} · Ref {inquiry.reference}</p></div><Link className="button secondary small" href={`/properties/${property.slug}`}>View property <ArrowRight size={13} /></Link></div>
      {inquiry.preferredViewingAt && <p className="notice" style={{ marginTop: 13 }}><span className="inline-actions"><CalendarDays size={14} />Viewing time recorded</span><br />{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: inquiry.viewingTimeZone ?? undefined }).format(inquiry.preferredViewingAt)}{inquiry.viewingTimeZone ? ` · ${inquiry.viewingTimeZone}` : ""}</p>}
      <div className="detail-section"><h3 className="subheading" style={{ fontSize: 20 }}>Status timeline</h3><div className="status-timeline">{(grouped.get(inquiry.id) ?? []).map((event) => <div className="timeline-event" key={event.id}><span className="timeline-dot" /><div><h3>{event.nextStatus.replaceAll("_", " ")}</h3><p>{event.note ?? "Status recorded"} · {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(event.createdAt)}</p></div></div>)}</div></div>
      <div className="notice"><MessageSquareText size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />Your original inquiry is private to you and the listing account. Replies are not handled in Haven yet; use Support for a help request.</div>
    </article>)}</div> : <div className="empty-state"><MessageCircle size={20} color="var(--forest)" /><h2 className="display" style={{ fontSize: 30 }}>No inquiries yet.</h2><p>When you ask about a published demo listing, its reference and next steps appear here.</p><Link className="button" href="/properties">Explore homes <ArrowRight size={14} /></Link></div>}
  </div>;
}
