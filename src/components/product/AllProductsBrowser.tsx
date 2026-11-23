"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { FiChevronDown, FiSearch, FiSliders, FiX } from "react-icons/fi";
import ProductCard from "@/components/product/ProductCard";
import { descendantIdSet, flattenWithDepth } from "@/lib/categoryTree";
import type {
  Category,
  Product,
  Segment,
  SegmentColor,
} from "@/types/Catalog";

/** Trimmed shapes the server page hands us — only what the browser needs. */
export type BrowserSegment = Pick<Segment, "id" | "slug" | "name" | "color">;
export type BrowserCategory = Pick<
  Category,
  "id" | "slug" | "name" | "parentId" | "menuOrder"
>;

type Filters = { segment: string; category: string; q: string };

const SEGMENT_DOT: Record<SegmentColor, string> = {
  blue: "bg-primary-500",
  orange: "bg-secondary-500",
  yellow: "bg-accent-500",
  green: "bg-success-500",
};
const dotClass = (color: string | undefined) =>
  SEGMENT_DOT[color as SegmentColor] ?? SEGMENT_DOT.blue;

const SELECTED_ROW =
  "bg-primary-500 text-white-base font-semibold shadow-[0_4px_12px_-4px_rgba(21,101,192,0.4)]";
const IDLE_ROW = "text-neutral-700 hover:bg-primary-50 hover:text-primary-700";
/** Zero-result rows stay clickable but recede. */
const MUTED_ROW = "text-neutral-400 hover:bg-primary-50 hover:text-primary-700";
const rowTone = (selected: boolean, muted: boolean) =>
  selected ? SELECTED_ROW : muted ? MUTED_ROW : IDLE_ROW;
const countTone = (selected: boolean, muted: boolean) =>
  selected ? "text-white/75" : muted ? "text-neutral-300" : "text-neutral-400";

/** URL keys this component owns. Anything else in the query (e.g. `view`)
 *  is left untouched when we write. */
const readFilters = (params: URLSearchParams | null): Filters => ({
  segment: params?.get("segment") ?? "",
  category: params?.get("category") ?? "",
  q: params?.get("q") ?? "",
});
const filtersKey = (f: Filters) =>
  [f.segment, f.category, f.q.trim()].join("\u0000");

const SEARCH_DEBOUNCE_MS = 300;

export default function AllProductsBrowser({
  products,
  segments,
  categoriesBySegment,
}: {
  products: Product[];
  segments: BrowserSegment[];
  /** Active categories per segment, keyed by `String(segment.id)`. */
  categoriesBySegment: Record<string, BrowserCategory[]>;
}) {
  const pathname = usePathname();
  const params = useSearchParams();

  // Filtering is local state so it's instant; the URL is kept in sync for
  // sharing. `lastWritten` remembers the query we last pushed so the sync
  // effect below can tell our own URL writes from real navigations (e.g.
  // clicking the "All products" tab while filtered must reset the view).
  const [filters, setFilters] = useState<Filters>(() => readFilters(params));
  const [mobileOpen, setMobileOpen] = useState(false);
  const lastWritten = useRef(filtersKey(readFilters(params)));
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const fromUrl = readFilters(params);
    const key = filtersKey(fromUrl);
    if (key === lastWritten.current) return;
    lastWritten.current = key;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    setFilters(fromUrl);
  }, [params]);

  useEffect(() => {
    const timer = searchTimer;
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  /* Plain history.replaceState (supported by the App Router and synced to
     useSearchParams) instead of router.replace: this page is force-dynamic,
     so router.replace would re-run the server page and refetch the whole
     catalogue on every click/keystroke — filtering here is purely local. */
  const writeUrl = (f: Filters) => {
    const next = new URLSearchParams(window.location.search);
    const set = (key: string, value: string) => {
      if (value) next.set(key, value);
      else next.delete(key);
    };
    set("segment", f.segment);
    set("category", f.category);
    set("q", f.q.trim());
    lastWritten.current = filtersKey(f);
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  };

  const update = (patch: Partial<Filters>, debounce = false) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (debounce) {
      searchTimer.current = setTimeout(() => writeUrl(next), SEARCH_DEBOUNCE_MS);
    } else {
      writeUrl(next);
    }
  };

  // ── Static lookups (props only) ──────────────────────────────────────
  const { rowsBySegment, allowedByCategory, categoryIndex } = useMemo(() => {
    const rows: Record<string, (BrowserCategory & { depth: number })[]> = {};
    const allowed = new Map<string, Set<string>>();
    const index: { cat: BrowserCategory; segment: BrowserSegment }[] = [];
    for (const seg of segments) {
      const cats = categoriesBySegment[String(seg.id)] ?? [];
      rows[String(seg.id)] = flattenWithDepth(cats);
      for (const cat of cats) {
        allowed.set(String(cat.id), descendantIdSet(cats, cat.id));
        index.push({ cat, segment: seg });
      }
    }
    return { rowsBySegment: rows, allowedByCategory: allowed, categoryIndex: index };
  }, [segments, categoriesBySegment]);

  // ── Resolve the URL slugs to real entities (unknown slugs are ignored) ─
  const activeSegment = filters.segment
    ? segments.find((s) => s.slug === filters.segment) ?? null
    : null;
  const activeCategory = filters.category
    ? categoryIndex.find(
        ({ cat, segment }) =>
          cat.slug === filters.category &&
          (!activeSegment || String(segment.id) === String(activeSegment.id))
      ) ?? null
    : null;

  // ── Filtering + counts ───────────────────────────────────────────────
  const needle = filters.q.trim().toLowerCase();
  const { searched, segmentCounts, categoryCounts } = useMemo(() => {
    const matches = needle
      ? products.filter(
          (p) =>
            (p.name ?? "").toLowerCase().includes(needle) ||
            (p.sku ?? "").toLowerCase().includes(needle) ||
            (p.shortDescription ?? "").toLowerCase().includes(needle)
        )
      : products;
    // Counts respect the search box (so they always match what a click
    // would show) and are descendant-inclusive for categories.
    const segCounts = new Map<string, number>();
    const catCounts = new Map<string, number>();
    for (const seg of segments) {
      const segId = String(seg.id);
      const inSeg = matches.filter((p) => String(p.segmentId) === segId);
      segCounts.set(segId, inSeg.length);
      for (const cat of categoriesBySegment[segId] ?? []) {
        const allowed = allowedByCategory.get(String(cat.id));
        catCounts.set(
          String(cat.id),
          allowed
            ? inSeg.filter((p) =>
                (p.categoryIds ?? []).some((id) => allowed.has(String(id)))
              ).length
            : 0
        );
      }
    }
    return { searched: matches, segmentCounts: segCounts, categoryCounts: catCounts };
  }, [products, segments, categoriesBySegment, allowedByCategory, needle]);

  const visible = useMemo(() => {
    let list = searched;
    if (activeSegment) {
      const segId = String(activeSegment.id);
      list = list.filter((p) => String(p.segmentId) === segId);
    }
    if (activeCategory) {
      const allowed = allowedByCategory.get(String(activeCategory.cat.id));
      if (allowed) {
        list = list.filter((p) =>
          (p.categoryIds ?? []).some((id) => allowed.has(String(id)))
        );
      }
    }
    return list;
  }, [searched, activeSegment, activeCategory, allowedByCategory]);

  const total = products.length;
  const hasFilters = !!(activeSegment || activeCategory || needle);
  const clearAll = () => update({ segment: "", category: "", q: "" });

  const selectSegment = (slug: string) =>
    update({ segment: slug, category: "" });
  const selectCategory = (cat: BrowserCategory, segment: BrowserSegment) =>
    update({ segment: segment.slug, category: cat.slug });

  // ── Render helpers ───────────────────────────────────────────────────
  const categoryRow = (
    cat: BrowserCategory & { depth: number },
    segment: BrowserSegment
  ) => {
    const selected =
      !!activeCategory && String(activeCategory.cat.id) === String(cat.id);
    const count = categoryCounts.get(String(cat.id)) ?? 0;
    const muted = count === 0 && !selected;
    return (
      <li key={cat.id}>
        <button
          type="button"
          aria-pressed={selected}
          onClick={() => selectCategory(cat, segment)}
          style={{ paddingLeft: `${0.75 + cat.depth * 0.85}rem` }}
          className={`w-full text-left pr-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between gap-1.5 ${rowTone(
            selected,
            muted
          )} ${cat.depth > 0 ? "text-[13px]" : "font-semibold"}`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {cat.depth > 0 && (
              <span
                aria-hidden
                className={selected ? "text-white/60" : "text-neutral-400"}
              >
                ↳
              </span>
            )}
            <span className="leading-snug">{cat.name}</span>
          </span>
          <span className={`text-xs shrink-0 ${countTone(selected, muted)}`}>
            {count}
          </span>
        </button>
      </li>
    );
  };

  const allRow = (label: string, count: number, selected: boolean, onClick: () => void) => (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onClick}
        className={`w-full flex items-center justify-between text-left px-3 py-2 rounded-lg text-sm transition-colors ${rowTone(
          selected,
          false
        )}`}
      >
        <span>{label}</span>
        <span className={`text-xs ${countTone(selected, false)}`}>{count}</span>
      </button>
    </li>
  );

  const activeSegmentRows = activeSegment
    ? rowsBySegment[String(activeSegment.id)] ?? []
    : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* ── Sidebar ─────────────────────────────────────────────────── */}
      <div className="lg:col-span-3">
        <aside className="lg:sticky lg:top-28" aria-label="Product filters">
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="all-products-filters"
            className="lg:hidden w-full mb-3 flex items-center justify-between gap-3 px-4 h-12 rounded-xl bg-white-base border border-neutral-200 text-sm font-semibold text-neutral-800 shadow-soft"
          >
            <span className="inline-flex items-center gap-2">
              <FiSliders className="text-primary-600" />
              Filters
              <span className="text-xs font-normal text-neutral-500">
                ({visible.length} of {total})
              </span>
            </span>
            <FiChevronDown
              className={`text-neutral-500 transition-transform ${mobileOpen ? "rotate-180" : ""}`}
            />
          </button>

          <div
            id="all-products-filters"
            className={`brand-panel ${mobileOpen ? "block" : "hidden lg:block"}`}
          >
            {/* Inner scroller keeps long category lists reachable while the
                panel is sticky on desktop. */}
            <div className="p-4 sm:p-5 space-y-6 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto overscroll-contain">
              {/* Search */}
              <div>
                <label
                  htmlFor="all-products-search"
                  className="brand-panel__eyebrow block mb-2"
                >
                  Search
                </label>
                <form
                  role="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    update({ q: filters.q });
                  }}
                  className="relative"
                >
                  <input
                    id="all-products-search"
                    type="search"
                    value={filters.q}
                    onChange={(e) => update({ q: e.target.value }, true)}
                    placeholder="Name, SKU or description"
                    autoComplete="off"
                    className="w-full h-11 pl-10 pr-3 rounded-lg border border-neutral-200 bg-white-base text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
                  />
                  <FiSearch
                    aria-hidden
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
                  />
                </form>
              </div>

              {/* Segment */}
              <div>
                <p className="brand-panel__eyebrow block mb-2">Segment</p>
                <ul className="space-y-1">
                  {allRow("All segments", searched.length, !activeSegment, () =>
                    selectSegment("")
                  )}
                  {segments.map((seg) => {
                    const selected =
                      !!activeSegment && String(activeSegment.id) === String(seg.id);
                    const count = segmentCounts.get(String(seg.id)) ?? 0;
                    const muted = count === 0 && !selected;
                    return (
                      <li key={seg.id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => selectSegment(seg.slug)}
                          className={`w-full flex items-center justify-between gap-2 text-left px-3 py-2 rounded-lg text-sm transition-colors ${rowTone(
                            selected,
                            muted
                          )}`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span
                              aria-hidden
                              className={`inline-block w-2 h-2 rounded-full shrink-0 ${dotClass(seg.color)} ${
                                selected ? "ring-2 ring-white/80" : ""
                              }`}
                            />
                            <span className="leading-snug">{seg.name}</span>
                          </span>
                          <span className={`text-xs shrink-0 ${countTone(selected, muted)}`}>
                            {count}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Category */}
              <div>
                <p className="brand-panel__eyebrow block mb-2">Category</p>
                {activeSegment ? (
                  <ul className="space-y-1">
                    {allRow(
                      "All categories",
                      segmentCounts.get(String(activeSegment.id)) ?? 0,
                      !activeCategory,
                      () => update({ category: "" })
                    )}
                    {activeSegmentRows.map((cat) => categoryRow(cat, activeSegment))}
                    {activeSegmentRows.length === 0 && (
                      <li className="px-3 py-2 text-xs text-neutral-500">
                        No categories in this segment yet.
                      </li>
                    )}
                  </ul>
                ) : (
                  <div className="space-y-4">
                    <ul className="space-y-1">
                      {allRow("All categories", searched.length, !activeCategory, () =>
                        update({ category: "" })
                      )}
                    </ul>
                    {segments.map((seg) => {
                      const rows = rowsBySegment[String(seg.id)] ?? [];
                      if (rows.length === 0) return null;
                      return (
                        <div key={seg.id}>
                          <p className="flex items-center gap-2 px-3 mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-neutral-500">
                            <span
                              aria-hidden
                              className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${dotClass(seg.color)}`}
                            />
                            <span className="leading-snug">{seg.name}</span>
                          </p>
                          <ul className="space-y-1">
                            {rows.map((cat) => categoryRow(cat, seg))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* ── Results ─────────────────────────────────────────────────── */}
      <div className="lg:col-span-9">
        <div className="mb-6 space-y-3">
          <p className="text-sm text-neutral-600" aria-live="polite">
            Showing <span className="font-bold text-neutral-900">{visible.length}</span>{" "}
            of {total} products
          </p>
          {hasFilters && (
            <div className="flex flex-wrap items-center gap-2">
              {activeSegment && (
                <button
                  type="button"
                  onClick={() => selectSegment("")}
                  aria-label={`Remove segment filter: ${activeSegment.name}`}
                  className="inline-flex items-center gap-2 h-8 pl-3 pr-2 rounded-full border border-primary-100 bg-primary-50 text-xs font-semibold text-primary-700 hover:bg-primary-100 transition-colors"
                >
                  <span
                    aria-hidden
                    className={`inline-block w-2 h-2 rounded-full ${dotClass(activeSegment.color)}`}
                  />
                  {activeSegment.name}
                  <FiX aria-hidden className="text-primary-500" />
                </button>
              )}
              {activeCategory && (
                <button
                  type="button"
                  onClick={() => update({ category: "" })}
                  aria-label={`Remove category filter: ${activeCategory.cat.name}`}
                  className="inline-flex items-center gap-2 h-8 pl-3 pr-2 rounded-full border border-primary-100 bg-primary-50 text-xs font-semibold text-primary-700 hover:bg-primary-100 transition-colors"
                >
                  {activeCategory.cat.name}
                  <FiX aria-hidden className="text-primary-500" />
                </button>
              )}
              {needle && (
                <button
                  type="button"
                  onClick={() => update({ q: "" })}
                  aria-label={`Remove search: ${filters.q.trim()}`}
                  className="inline-flex items-center gap-2 h-8 pl-3 pr-2 rounded-full border border-primary-100 bg-primary-50 text-xs font-semibold text-primary-700 hover:bg-primary-100 transition-colors max-w-full"
                >
                  <span className="truncate">“{filters.q.trim()}”</span>
                  <FiX aria-hidden className="text-primary-500 shrink-0" />
                </button>
              )}
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1 h-8 px-2 text-xs font-semibold text-primary-600 hover:text-primary-700"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-neutral-100 bg-white-base p-12 text-center">
            <p className="text-lg font-bold text-neutral-900">
              No products match your filters.
            </p>
            <p className="mt-2 text-sm text-neutral-500">
              Try clearing the search or selecting a different category.
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearAll}
                className="mt-5 inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-primary-500 text-sm font-semibold text-white-base hover:bg-primary-600 transition-colors"
              >
                <FiX aria-hidden /> Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {visible.map((p, i) => (
              <ProductCard key={p.id} product={p} priority={i < 3} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
