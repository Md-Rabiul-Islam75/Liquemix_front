import { redirect } from "next/navigation";
import { apiGetOr } from "@/lib/api";
import { fetchCategoriesBySegment } from "@/data/categories";
import { fetchAllPublishedProducts, fetchProductById } from "@/data/products";
import { fetchSegments } from "@/data/segments";
import type { EmbeddedDocumentRow } from "@/data/downloads";
import type { Product, ProductDocument, SegmentColor } from "@/types/Catalog";

/**
 * Shared helpers for the permanent TDS link, liquemix.com/tds/{productId}.
 *
 * Printed QR codes (company profile, labels) carry this link, never the
 * TDS file URL: every upload stores the PDF under a new random file name,
 * so a file URL would break printed codes after the next TDS update. The
 * product ID never changes, and these routes always resolve the newest TDS.
 */

/** Product IDs are numeric; anything else is rejected before any API call. */
export function isProductId(id: string): boolean {
  return /^\d+$/.test(id);
}

/** The newest TDS attached to a product (by upload date), if any. */
export function latestTds(product: Product): ProductDocument | undefined {
  const tds = (product.documents ?? []).filter((d) => d.type === "TDS");
  return tds.sort((a, b) => (b.uploadedAt ?? "").localeCompare(a.uploadedAt ?? ""))[0];
}

/** Human-readable download name, e.g. "Lique silica X-1000 - TDS.pdf". */
export function tdsFilename(product: Product): string {
  const base = product.name
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return `${base || "LiqueMix"} - TDS.pdf`;
}

/** "EN" → "English"; unknown codes are shown as given. */
export function languageName(code: string | undefined): string {
  const names: Record<string, string> = { EN: "English", BN: "Bangla" };
  return code ? names[code.toUpperCase()] ?? code : "";
}

/** "2026-09-03" → "3 Sep 2026"; returns "" for missing or invalid dates. */
export function formatDocDate(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // Explicit month names: Intl's en-GB short month is "Sept" on newer runtimes.
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Where the server should fetch an uploaded file from. Stored URLs are
 * public (https://liquemix.com/files/...); in production the frontend
 * container reaches the backend directly via BACKEND_INTERNAL_URL instead
 * of going out through the public domain.
 */
function backendFileUrl(publicUrl: string): string {
  const base = process.env.BACKEND_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base || !/^https?:\/\//i.test(publicUrl)) return publicUrl;
  const u = new URL(publicUrl);
  return `${base.replace(/\/+$/, "")}${u.pathname}${u.search}`;
}

function contentDisposition(type: "inline" | "attachment", filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "").replace(/["\\]/g, "");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/**
 * Stream a product's newest TDS from the same origin as the page, so the
 * in-page viewer can load it without CORS and downloads get a readable
 * file name. Unknown products and products without a TDS are sent to the
 * TDS landing page, which explains what is available.
 */
export async function tdsPdfResponse(
  id: string,
  disposition: "inline" | "attachment"
): Promise<Response> {
  const product = isProductId(id) ? await fetchProductById(id) : undefined;
  const tds = product ? latestTds(product) : undefined;
  if (!product || !tds) redirect(`/tds/${id}`);

  const upstream = await fetch(backendFileUrl(tds.url), { cache: "no-store" });
  if (!upstream.ok || !upstream.body) {
    return new Response("The Technical Data Sheet could not be loaded. Please try again.", {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const headers = new Headers({
    "Content-Type": "application/pdf",
    "Content-Disposition": contentDisposition(disposition, tdsFilename(product)),
    // Short cache: a new TDS upload should reach scanners within minutes.
    "Cache-Control": "public, max-age=300",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { status: 200, headers });
}

// ─── Master TDS page (liquemix.com/tds) ──────────────────────────────

/** One heading on the master page: a product category, as on the company profile. */
export type TdsDirectoryGroup = {
  /** URL key for ?category= (the category slug). */
  key: string;
  name: string;
  /** Colour of the category's segment, for the dot next to its name. */
  color: SegmentColor;
};

export type TdsDirectoryItem = {
  id: string;
  name: string;
  groupKey: string;
  /** Number on the company profile product list (page 04), if it has one. */
  no?: number;
  imageUrl?: string;
  imageAlt?: string;
  sizeKb?: number;
  /** e.g. "3 Sep 2026" (formatted on the server). */
  updatedLabel?: string;
};

const SEGMENT_COLORS: readonly SegmentColor[] = ["blue", "orange", "yellow", "green"];

/**
 * Product IDs in the order of the printed company profile's product list
 * (page 04, numbered 1–30). The master QR code is printed in that profile,
 * so /tds lists categories and products in the same order and shows the
 * same numbers. Update this list if the profile is reprinted with a new
 * order. A product that is not listed still appears, after the numbered
 * ones of its category, without a number.
 */
const PROFILE_ORDER: readonly number[] = [
  13, 26, 8, 16, 17, 32, 25, // Admixture 1–7
  5, 6, 31, 7, // Waterproofing 8–11
  11, 21, // Repair & Retrofitting 12–13
  12, 28, // Grouts & Anchoring 14–15
  10, // Adhesive 16
  19, 24, // Flooring System 17–18
  9, 34, 18, 27, 15, 23, 14, // Protective Coating & Decorative Paints 19–25
  22, 29, 30, // Grinding Aids & Micro Silica 26–28
  33, // Soil Treatment System 29
  20, // Pumping Aids 30
];

/**
 * Every published product that has a TDS, for the master QR code page,
 * grouped by product category in company-profile order.
 *
 * Data: the published product list, the published documents list (the TDS
 * per product) and each segment's categories. A product goes under its
 * first visible category; one with no visible category goes under its
 * segment's name. A product added in admin with a TDS appears here
 * automatically; one without a TDS stays hidden until a TDS is uploaded.
 */
export async function fetchTdsDirectory(): Promise<{
  items: TdsDirectoryItem[];
  groups: TdsDirectoryGroup[];
}> {
  const [products, docs, segments] = await Promise.all([
    fetchAllPublishedProducts(),
    apiGetOr<EmbeddedDocumentRow[]>("/api/v1/catalog/products/media/documents", []),
    fetchSegments(),
  ]);
  const categoryLists = await Promise.all(segments.map((s) => fetchCategoriesBySegment(s.id)));

  const newestTds = new Map<string, EmbeddedDocumentRow>();
  for (const d of docs) {
    if (d.type !== "TDS" || d.productId == null) continue;
    const key = String(d.productId);
    const prev = newestTds.get(key);
    if (!prev || (d.uploadedAt ?? "") > (prev.uploadedAt ?? "")) newestTds.set(key, d);
  }

  type GroupInfo = TdsDirectoryGroup & { segmentIndex: number; menuOrder: number };
  const groupsById = new Map<string, GroupInfo>();
  const usedKeys = new Set<string>();
  const uniqueKey = (slug: string, id: string) => {
    const key = slug && !usedKeys.has(slug) ? slug : `${slug || "group"}-${id}`;
    usedKeys.add(key);
    return key;
  };
  const colorOf = (c: SegmentColor | undefined): SegmentColor =>
    c && SEGMENT_COLORS.includes(c) ? c : "blue";

  segments.forEach((seg, segmentIndex) => {
    for (const c of categoryLists[segmentIndex] ?? []) {
      if (c.isActive === false) continue;
      groupsById.set(`category:${c.id}`, {
        key: uniqueKey(c.slug, String(c.id)),
        name: c.name,
        color: colorOf(seg.color),
        segmentIndex,
        menuOrder: c.menuOrder ?? 0,
      });
    }
  });
  const segmentIndexById = new Map(segments.map((s, i) => [String(s.id), i]));
  const segmentGroup = (segmentId: string): GroupInfo => {
    const id = `segment:${segmentId}`;
    let g = groupsById.get(id);
    if (!g) {
      const i = segmentIndexById.get(segmentId) ?? segments.length;
      const seg = segments[i];
      g = {
        key: uniqueKey(seg?.slug ?? "other", segmentId),
        name: seg?.name ?? "Other products",
        color: colorOf(seg?.color),
        segmentIndex: i,
        menuOrder: Number.MAX_SAFE_INTEGER,
      };
      groupsById.set(id, g);
    }
    return g;
  };

  const profileIndex = new Map(PROFILE_ORDER.map((id, i) => [String(id), i]));
  const rank = (id: string) => profileIndex.get(id) ?? Number.MAX_SAFE_INTEGER;

  const items: TdsDirectoryItem[] = products
    .filter((p) => newestTds.has(String(p.id)))
    .map((p) => {
      const tds = newestTds.get(String(p.id))!;
      const image = (p.images ?? []).find((i) => i.isPrimary) ?? p.images?.[0];
      const category = (p.categoryIds ?? [])
        .map((cid) => groupsById.get(`category:${cid}`))
        .find(Boolean);
      const index = profileIndex.get(String(p.id));
      return {
        id: String(p.id),
        name: p.name,
        groupKey: (category ?? segmentGroup(String(p.segmentId))).key,
        no: index == null ? undefined : index + 1,
        imageUrl: image?.url,
        imageAlt: image?.alt || p.name,
        sizeKb: tds.fileSizeKb ?? undefined,
        updatedLabel: formatDocDate(tds.uploadedAt ?? undefined) || undefined,
      };
    })
    .sort(
      (a, b) =>
        rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, "en", { sensitivity: "base" })
    );

  // A category comes where its first product sits on the profile list;
  // categories with no numbered product follow in segment and menu order.
  const firstRank = new Map<string, number>();
  for (const i of items) {
    const r = rank(i.id);
    if (r < (firstRank.get(i.groupKey) ?? Infinity)) firstRank.set(i.groupKey, r);
  }
  const groups = [...groupsById.values()]
    .filter((g) => firstRank.has(g.key))
    .sort(
      (a, b) =>
        firstRank.get(a.key)! - firstRank.get(b.key)! ||
        a.segmentIndex - b.segmentIndex ||
        a.menuOrder - b.menuOrder ||
        a.name.localeCompare(b.name, "en", { sensitivity: "base" })
    )
    .map(({ key, name, color }) => ({ key, name, color }));

  return { items, groups };
}
