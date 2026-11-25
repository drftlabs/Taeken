import Link from "next/link";
import { notFound } from "next/navigation";
import { getCollectionBySlug, getProducts, getColors } from "@/lib/data";
import CollectionList from "@/components/CollectionList";

export const revalidate = 60;
export const dynamicParams = true;
export async function generateStaticParams() { return []; } // pages are built on first visit, then cached (ISR)

export async function generateMetadata({ params }) {
  if (params.slug === "all") return { title: "Shop all sneakers" };
  const c = await getCollectionBySlug(params.slug);
  return { title: c ? c.name : "Collection" };
}


export default async function Collection({ params }) {
  const all = params.slug === "all";
  const col = all ? { name: "All sneakers", slug: "all", kanji: "街" } : await getCollectionBySlug(params.slug);
  if (!col) notFound();
  const [products, colors] = await Promise.all([getProducts({ collectionId: all ? undefined : col.id }), getColors()]);
  const words = col.name.split(" ");
  return (
    <div className="page">
      <div className="wrap">
        <div className="crumbs"><Link href="/">Home</Link><span>Shop</span><span>{col.name}</span></div>
        <CollectionList eyebrow={all ? "The full rotation" : "Collection"} first={words.slice(0, -1).join(" ")} last={words.slice(-1)} products={products} colors={colors} />
      </div>
    </div>
  );
}
