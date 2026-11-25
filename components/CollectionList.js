"use client";
import { useEffect, useMemo, useState } from "react";
import ProductGrid from "./ProductGrid";

const SORTS = [["", "Featured"], ["price-asc", "Price: low to high"], ["price-desc", "Price: high to low"]];

// Heading + sort bar + grid. Sorting happens in the browser, so the collection page itself can be cached (no per-visit server work).
export default function CollectionList({ eyebrow, first, last, products, colors }) {
  const [sort, setSort] = useState("");
  useEffect(() => { try { const s = new URLSearchParams(location.search).get("sort") || ""; if (SORTS.some(([k]) => k === s)) setSort(s); } catch {} }, []);
  const list = useMemo(() => sort === "price-asc" ? [...products].sort((a, b) => a.price - b.price) : sort === "price-desc" ? [...products].sort((a, b) => b.price - a.price) : products, [products, sort]);
  const pick = (k) => { setSort(k); try { history.replaceState(null, "", k ? `?sort=${k}` : location.pathname); } catch {} };
  return (
    <>
      <div className="col-head">
        <div><p className="eyebrow">{eyebrow}</p><h1 className="page-title">{first} <em>{last}</em></h1><span className="note"><b>{products.length}</b> pairs</span></div>
        <div className="sortbar" aria-label="Sort">{SORTS.map(([k, l]) => <button key={k} type="button" className={sort === k ? "on" : ""} onClick={() => pick(k)}>{l}</button>)}</div>
      </div>
      {products.length ? <ProductGrid key={sort} products={list} colors={colors} collapse={false} /> : <p className="empty-state">No pairs in this collection yet. Check back soon.</p>}
    </>
  );
}
