import Link from "next/link";
import { Bookmark, ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/session";
import { getUserFavorites } from "@/lib/queries";
import { PropertyCard } from "@/components/property-card";
import { AccountNavigation } from "@/components/account-navigation";

export const dynamic = "force-dynamic";

export default async function FavoritesPage() {
  const user = await requireUser();
  const favorites = await getUserFavorites(user.id);
  return <div className="shell"><header className="page-heading"><span className="eyebrow">Your shortlist</span><h1 className="display">Saved homes, all in one place.</h1><p className="body-copy">Keep a small set of places you want to revisit. Saved items are private to your account.</p></header><AccountNavigation />
    {favorites.length ? <div className="property-grid">{favorites.map(({ property }) => <PropertyCard property={property} key={property.id} isFavorite />)}</div> : <div className="empty-state"><Bookmark size={21} color="var(--forest)" /><h2 className="display" style={{ fontSize: 31 }}>A shortlist starts with one good place.</h2><p>Save homes from search results or details pages to find them here later.</p><Link className="button" href="/properties">Explore demo homes <ArrowRight size={14} /></Link></div>}
  </div>;
}
