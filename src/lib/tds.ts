import { redirect } from "next/navigation";
import { apiGetOr } from "@/lib/api";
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

export type TdsDirectorySegment = {
  id: string;
  name: string;
  color: SegmentColor;
};

export type TdsDirectoryItem = {
  id: string;
  name: string;
  segmentId: string;
  imageUrl?: string;
  imageAlt?: string;
  sizeKb?: number;
  /** e.g. "3 Sep 2026" (formatted on the server). */
  updatedLabel?: string;
};

const SEGMENT_COLORS: readonly SegmentColor[] = ["blue", "orange", "yellow", "green"];

/**
 * Every published product that has a TDS, for the master QR code page.
 *
 * Two cached calls: the published product list (names, photos, segments)
 * and the published documents list (the TDS per product). A product added
 * in admin with a TDS appears here automatically; one without a TDS stays
 * hidden until a TDS is uploaded.
 */
export async function fetchTdsDirectory(): Promise<{
  items: TdsDirectoryItem[];
  segments: TdsDirectorySegment[];
}> {
  const [products, docs, segments] = await Promise.all([
    fetchAllPublishedProducts(),
    apiGetOr<EmbeddedDocumentRow[]>("/api/v1/catalog/products/media/documents", []),
    fetchSegments(),
  ]);

  const newestTds = new Map<string, EmbeddedDocumentRow>();
  for (const d of docs) {
    if (d.type !== "TDS" || d.productId == null) continue;
    const key = String(d.productId);
    const prev = newestTds.get(key);
    if (!prev || (d.uploadedAt ?? "") > (prev.uploadedAt ?? "")) newestTds.set(key, d);
  }

  const items: TdsDirectoryItem[] = products
    .filter((p) => newestTds.has(String(p.id)))
    .map((p) => {
      const tds = newestTds.get(String(p.id))!;
      const image = (p.images ?? []).find((i) => i.isPrimary) ?? p.images?.[0];
      return {
        id: String(p.id),
        name: p.name,
        segmentId: String(p.segmentId),
        imageUrl: image?.url,
        imageAlt: image?.alt || p.name,
        sizeKb: tds.fileSizeKb ?? undefined,
        updatedLabel: formatDocDate(tds.uploadedAt ?? undefined) || undefined,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

  const used = new Set(items.map((i) => i.segmentId));
  return {
    items,
    segments: segments
      .filter((s) => used.has(String(s.id)))
      .map((s) => ({
        id: String(s.id),
        name: s.name,
        color: SEGMENT_COLORS.includes(s.color) ? s.color : "blue",
      })),
  };
}
