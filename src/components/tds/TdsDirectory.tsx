"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { FiDownload, FiEye, FiFileText, FiSearch, FiX } from "react-icons/fi";
import SafeImage from "@/components/common/SafeImage";
import type { TdsDirectoryGroup, TdsDirectoryItem } from "@/lib/tds";
import type { SegmentColor } from "@/types/Catalog";

const DOT: Record<SegmentColor, string> = {
  blue: "bg-primary-500",
  orange: "bg-secondary-500",
  yellow: "bg-accent-500",
  green: "bg-success-500",
};

/**
 * Searchable list of every product's TDS (master QR code page), grouped by
 * category in company-profile order. Filtering happens in the browser, so
 * it is instant; the current filter is mirrored into the URL
 * (?category=&q=) so a filtered view can be shared, without re-rendering
 * the server page on every keystroke.
 */
export default function TdsDirectory({
  items,
  groups,
  initialCategory = "",
  initialQuery = "",
}: {
  items: TdsDirectoryItem[];
  groups: TdsDirectoryGroup[];
  initialCategory?: string;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(
    groups.some((g) => g.key === initialCategory) ? initialCategory : ""
  );

  // Keep the address bar in step with the filters (no navigation).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const params = new URLSearchParams();
      if (category) params.set("category", category);
      if (query.trim()) params.set("q", query.trim());
      const qs = params.toString();
      window.history.replaceState(null, "", qs ? `/tds?${qs}` : "/tds");
    }, 250);
    return () => clearTimeout(t);
  }, [category, query]);

  // Search matches the product name, its category name, or its number on
  // the company profile ("12" finds product No. 12).
  const needle = query.trim().toLowerCase();
  const matching = useMemo(() => {
    if (!needle) return items;
    const groupName = new Map(groups.map((g) => [g.key, g.name.toLowerCase()]));
    const asNumber = /^\d{1,3}$/.test(needle) ? Number(needle) : null;
    return items.filter(
      (i) =>
        (asNumber != null && i.no === asNumber) ||
        i.name.toLowerCase().includes(needle) ||
        (groupName.get(i.groupKey) ?? "").includes(needle)
    );
  }, [items, groups, needle]);
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const i of matching) c.set(i.groupKey, (c.get(i.groupKey) ?? 0) + 1);
    return c;
  }, [matching]);
  const shown = category ? matching.filter((i) => i.groupKey === category) : matching;
  const sections = groups
    .map((g) => ({ group: g, rows: shown.filter((i) => i.groupKey === g.key) }))
    .filter((s) => s.rows.length > 0);

  const clearAll = () => {
    setQuery("");
    setCategory("");
  };

  const chipClass = (active: boolean) =>
    `shrink-0 inline-flex items-center gap-2 h-9 px-3.5 rounded-full border text-sm font-semibold whitespace-nowrap transition-colors sm:h-8 sm:gap-1.5 sm:px-3 sm:text-[13px] ${
      active
        ? "bg-primary-500 border-primary-500 text-white-base"
        : "bg-white-base border-neutral-200 text-neutral-700 hover:border-primary-300 hover:text-primary-700"
    }`;

  return (
    <>
      {/* Toolbar: search + category chips. Sticky so filters stay at hand. */}
      <div className="sticky top-0 z-20 border-b border-neutral-100 bg-white-base/95 backdrop-blur">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-3 flex flex-col gap-3">
          <div className="relative w-full sm:max-w-md">
            <label htmlFor="tds-search" className="sr-only">
              Search products
            </label>
            <FiSearch
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              id="tds-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search a product or number"
              autoComplete="off"
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-neutral-200 bg-neutral-50 text-base sm:text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
              >
                <FiX aria-hidden />
              </button>
            )}
          </div>
          <div
            role="group"
            aria-label="Filter by category"
            className="-mx-4 px-4 sm:-mx-6 sm:px-6 xl:mx-0 xl:px-0 flex gap-2 overflow-x-auto xl:flex-wrap sm:gap-1.5 [scrollbar-width:none]"
          >
            <button
              type="button"
              aria-pressed={category === ""}
              onClick={() => setCategory("")}
              className={chipClass(category === "")}
            >
              All <span className="opacity-75">{matching.length}</span>
            </button>
            {groups.map((g) => {
              const n = counts.get(g.key) ?? 0;
              const active = category === g.key;
              return (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={active}
                  disabled={n === 0 && !active}
                  onClick={() => setCategory(active ? "" : g.key)}
                  className={`${chipClass(active)} disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  {!active && <span aria-hidden className={`h-2 w-2 rounded-full ${DOT[g.color]}`} />}
                  {g.name} <span className="opacity-75">{n}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-5 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-neutral-500" aria-live="polite">
            Showing <span className="font-semibold text-neutral-900">{shown.length}</span> of{" "}
            {items.length} products
          </p>
          {(query || category) && (
            <button
              type="button"
              onClick={clearAll}
              className="text-sm font-semibold text-primary-600 hover:text-primary-700"
            >
              Clear filters
            </button>
          )}
        </div>

        {sections.length === 0 ? (
          <div className="rounded-2xl border border-neutral-100 bg-white-base px-6 py-12 text-center">
            <p className="font-semibold text-neutral-900">
              No product matches &ldquo;{query.trim()}&rdquo;.
            </p>
            <p className="mt-1 text-sm text-neutral-500">
              Check the spelling, or clear the search to see every product.
            </p>
            <button
              type="button"
              onClick={clearAll}
              className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white-base hover:bg-primary-600"
            >
              Show all products
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {sections.map(({ group: g, rows }) => (
              <section key={g.key} aria-labelledby={`cat-${g.key}`}>
                <h2
                  id={`cat-${g.key}`}
                  className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-neutral-800"
                >
                  <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[g.color]}`} />
                  {g.name}
                  <span className="font-normal tracking-normal text-neutral-400">{rows.length}</span>
                </h2>
                <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 xl:grid-cols-3">
                  {rows.map((item) => (
                    <TdsRow key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function TdsRow({ item }: { item: TdsDirectoryItem }) {
  const meta = ["PDF", item.sizeKb ? `${item.sizeKb} KB` : "", item.updatedLabel ?? ""]
    .filter(Boolean)
    .join(" · ");
  const placeholder = (
    <span className="absolute inset-0 grid place-items-center text-neutral-300">
      <FiFileText aria-hidden className="text-xl" />
    </span>
  );
  // Phone: one line (photo | name | actions). Tablet and up: the photo
  // spans two rows and the actions sit under the name, so names and
  // details keep their width in the 2- and 3-column grids.
  return (
    <li className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border border-neutral-100 bg-white-base p-2.5 transition-colors hover:border-primary-200 sm:grid-cols-[104px_minmax(0,1fr)] sm:gap-y-2.5 sm:p-3">
      <div className="relative h-12 w-16 overflow-hidden rounded-lg bg-neutral-50 sm:row-span-2 sm:h-auto sm:min-h-[78px] sm:w-[104px] sm:self-stretch">
        {item.imageUrl ? (
          <SafeImage
            src={encodeURI(item.imageUrl)}
            alt={item.imageAlt ?? item.name}
            fill
            sizes="80px"
            className="object-cover"
            fallback={placeholder}
          />
        ) : (
          placeholder
        )}
      </div>
      <div className="min-w-0 sm:self-end">
        <p className="text-sm font-semibold leading-snug text-neutral-900 sm:text-[15px]">
          {item.no != null && (
            <span
              title={`No. ${item.no} in the company profile`}
              className="mr-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-primary-50 px-1 align-[1px] text-[11px] font-bold tabular-nums text-primary-700"
            >
              {item.no}
            </span>
          )}
          {item.name}
        </p>
        <p className="mt-0.5 text-xs text-neutral-500">{meta}</p>
      </div>
      <div className="flex items-center gap-1.5 sm:self-start">
        <Link
          href={`/tds/${item.id}/view?from=all`}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-success-600 px-3 text-xs font-semibold text-white-base hover:bg-success-700 sm:px-3.5"
        >
          <FiEye aria-hidden className="hidden sm:inline" /> View
        </Link>
        <a
          href={`/tds/${item.id}/download`}
          aria-label={`Download ${item.name} TDS`}
          title="Download PDF"
          className="inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-200 text-xs font-semibold text-neutral-700 hover:border-primary-300 hover:text-primary-700 sm:w-auto sm:px-3"
        >
          <FiDownload aria-hidden />
          <span className="hidden sm:inline">Download</span>
        </a>
      </div>
    </li>
  );
}
