import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { FiArrowUpRight, FiGrid, FiLayers } from "react-icons/fi";
import PageHeader from "@/components/common/PageHeader";
import AllProductsBrowser, {
  type BrowserCategory,
  type BrowserSegment,
} from "@/components/product/AllProductsBrowser";
import { fetchSegments } from "@/data/segments";
import { fetchCategoriesBySegment } from "@/data/categories";
import { fetchAllPublishedProducts } from "@/data/products";
import type { Category, Product, SegmentColor } from "@/types/Catalog";

export const metadata: Metadata = {
  title: "Products — Construction-chemical catalogue",
  description:
    "Browse every LiqueMix construction-chemical product with photos, and filter the catalogue by segment, category or name.",
};

/** Render fresh each request so product cards always show current images
 *  (re-uploads mint new file UUIDs) instead of a stale pre-rendered grid. */
export const dynamic = "force-dynamic";

type Props = {
  // segment / category / q are read client-side by AllProductsBrowser
  // (useSearchParams) so filtering stays instant; only `view` matters here.
  searchParams: Promise<{
    view?: string;
    segment?: string;
    category?: string;
    q?: string;
  }>;
};

const SEGMENT_COLORS: readonly string[] = ["blue", "orange", "yellow", "green"];
/** Unknown colours (e.g. a future segment) fall back to brand blue so a
 *  colour-keyed class lookup can never come back undefined. */
const safeColor = (color: string | undefined): SegmentColor =>
  SEGMENT_COLORS.includes(color ?? "") ? (color as SegmentColor) : "blue";

/** Card-sized product for the client browser: just what ProductCard and
 *  the filters read (primary image, TDS link, segment + category ids). */
function toCardProduct(p: Product): Product {
  const primaryImage =
    (p.images ?? []).find((img) => img.isPrimary) ?? p.images?.[0];
  const tds = (p.documents ?? []).find((d) => d.type === "TDS");
  return {
    id: p.id,
    sku: p.sku,
    slug: p.slug,
    name: p.name,
    shortDescription: p.shortDescription,
    segmentId: p.segmentId,
    segmentSlug: p.segmentSlug,
    segmentName: p.segmentName,
    // Only normalise when present: ProductCard falls back to the mock
    // segment lookup when segmentColor is missing.
    segmentColor: p.segmentColor ? safeColor(p.segmentColor) : undefined,
    categoryIds: p.categoryIds ?? [],
    images: primaryImage ? [primaryImage] : [],
    documents: tds ? [tds] : [],
    applicationAreas: [],
    advantages: [],
    packaging: [],
    isNew: p.isNew,
    isFeatured: p.isFeatured,
    publishedAt: p.publishedAt,
  };
}

const SEGMENT_BG: Record<SegmentColor, string> = {
  blue: "from-primary-700 to-primary-500",
  orange: "from-secondary-700 to-secondary-500",
  yellow: "from-accent-600 to-accent-400",
  green: "from-success-700 to-success-500",
};

const PANEL_VARIANT: Record<SegmentColor, string> = {
  blue: "brand-panel-blue",
  orange: "brand-panel-orange",
  yellow: "brand-panel-yellow",
  green: "brand-panel-green",
};

const SEGMENT_SHADOW: Record<SegmentColor, string> = {
  blue: "shadow-[var(--shadow-segment-blue)]",
  orange: "shadow-[var(--shadow-segment-orange)]",
  yellow: "shadow-[var(--shadow-segment-yellow)]",
  green: "shadow-[var(--shadow-segment-green)]",
};

type RootWithDescendantCount = Category & { descendantCount: number };

export default async function ProductsHomePage({ searchParams }: Props) {
  const { view } = await searchParams;
  const showSegments = view === "segments";

  const [segments, allPublished] = await Promise.all([
    fetchSegments(),
    fetchAllPublishedProducts(),
  ]);
  // Group live products by segment so each card's "N products" count
  // matches the segment landing page (single source of truth — both
  // surfaces now read the same fetched array).
  const productsBySegmentId = new Map<string, typeof allPublished>();
  for (const p of allPublished) {
    const key = String(p.segmentId);
    if (!productsBySegmentId.has(key)) productsBySegmentId.set(key, []);
    productsBySegmentId.get(key)!.push(p);
  }
  // Fetch each segment's full category list in parallel. We surface
  // only roots in the panel grid (the catalogue index is a landing
  // page, not a full taxonomy view), but we annotate each root with a
  // descendant count so customers see that deeper levels exist and
  // know to drill into the segment page.
  const categoriesPerSegment = await Promise.all(
    segments.map((s) => fetchCategoriesBySegment(s.id))
  );
  const rootCategoriesBySegmentId = new Map<string, RootWithDescendantCount[]>(
    segments.map((s, i) => {
      const all = categoriesPerSegment[i].filter((c) => c.isActive !== false);
      const childrenOf = new Map<string | number | null, Category[]>();
      for (const c of all) {
        const key = c.parentId ?? null;
        if (!childrenOf.has(key)) childrenOf.set(key, []);
        childrenOf.get(key)!.push(c);
      }
      const countDescendants = (id: string | number): number => {
        const kids = childrenOf.get(id) ?? [];
        return kids.reduce((sum, k) => sum + 1 + countDescendants(k.id), 0);
      };
      const roots = (childrenOf.get(null) ?? [])
        .sort((a, b) => a.menuOrder - b.menuOrder)
        .map((r) => ({ ...r, descendantCount: countDescendants(r.id) }));
      return [String(s.id), roots];
    })
  );

  // Trimmed props for the All-products browser (client component): no
  // hero images / long copy, active categories only.
  const browserSegments: BrowserSegment[] = segments.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    color: safeColor(s.color),
  }));
  const browserCategories: Record<string, BrowserCategory[]> =
    Object.fromEntries(
      segments.map((s, i) => [
        String(s.id),
        categoriesPerSegment[i]
          .filter((c) => c.isActive !== false)
          .map((c) => ({
            id: c.id,
            slug: c.slug,
            name: c.name,
            parentId: c.parentId ?? null,
            menuOrder: c.menuOrder,
          })),
      ])
    );

  const tabClass = (active: boolean) =>
    `inline-flex items-center gap-2 h-14 -mb-px border-b-2 text-sm font-semibold whitespace-nowrap transition-colors ${
      active
        ? "border-primary-600 text-primary-700"
        : "border-transparent text-neutral-600 hover:text-primary-700 hover:border-primary-200"
    }`;

  return (
    <>
      <PageHeader
        eyebrow="Products"
        title="Engineered for every layer of the build."
        description="Construction chemicals across five segments, each with complete technical documentation. Every product has a Technical Data Sheet and clear application areas."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Products" }]}
        variant="default"
      />

      <div className="bg-white-base border-b border-neutral-200">
        <div className="container-page">
          <nav aria-label="Product views" className="flex gap-6 sm:gap-8">
            <Link
              href="/products"
              aria-current={!showSegments ? "page" : undefined}
              className={tabClass(!showSegments)}
            >
              <FiGrid aria-hidden />
              All products
              <span
                className={`inline-flex items-center justify-center min-w-6 h-5 px-1.5 rounded-full text-[11px] font-bold ${
                  !showSegments
                    ? "bg-primary-500 text-white-base"
                    : "bg-neutral-100 text-neutral-500"
                }`}
              >
                <span className="sr-only">(</span>
                {allPublished.length}
                <span className="sr-only">)</span>
              </span>
            </Link>
            <Link
              href="/products?view=segments"
              aria-current={showSegments ? "page" : undefined}
              className={tabClass(showSegments)}
            >
              <FiLayers aria-hidden />
              Browse by segment
            </Link>
          </nav>
        </div>
      </div>

      {!showSegments ? (
        <section className="py-10 md:py-14">
          <div className="container-page">
            <Suspense fallback={<div className="min-h-[60vh]" aria-busy="true" />}>
              <AllProductsBrowser
                products={allPublished.map(toCardProduct)}
                segments={browserSegments}
                categoriesBySegment={browserCategories}
              />
            </Suspense>
          </div>
        </section>
      ) : (
        <section className="section">
          <div className="container-page">
            <div className="space-y-8">
              {segments.map((seg, i) => {
                const cats = rootCategoriesBySegmentId.get(String(seg.id)) ?? [];
                const products = productsBySegmentId.get(String(seg.id)) ?? [];
                const isLight = seg.color === "yellow";
                const color = safeColor(seg.color);
                return (
                  <div
                    key={seg.id}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
                  >
                    <Link
                      href={`/products/${seg.slug}`}
                      className={`lg:col-span-4 relative rounded-2xl overflow-hidden p-8 flex flex-col justify-between min-h-[260px] bg-gradient-to-br ${SEGMENT_BG[color]} ${SEGMENT_SHADOW[color]} ${
                        isLight ? "text-neutral-900" : "text-white-base"
                      }`}
                    >
                      <div
                        aria-hidden
                        className="absolute -right-12 -top-12 w-48 h-48 rounded-full border opacity-20"
                        style={{
                          borderColor: isLight
                            ? "rgba(0,0,0,0.4)"
                            : "rgba(255,255,255,0.6)",
                        }}
                      />
                      <div className="relative">
                        <span
                          className={`text-xs font-bold tracking-[0.18em] uppercase ${
                            isLight ? "text-neutral-700" : "text-white/80"
                          }`}
                        >
                          Segment 0{i + 1}
                        </span>
                        <h2 className="mt-2 text-3xl font-bold leading-tight">
                          {seg.name}
                        </h2>
                        <p
                          className={`mt-3 text-sm ${
                            isLight ? "text-neutral-800" : "text-white/85"
                          }`}
                        >
                          {seg.description}
                        </p>
                      </div>
                      <div className="relative flex items-center justify-between mt-6">
                        <span className="text-sm font-semibold">
                          {products.length} products · {seg.solutionCount} systems
                        </span>
                        <FiArrowUpRight className="text-2xl" />
                      </div>
                    </Link>

                    <div className={`lg:col-span-8 ${PANEL_VARIANT[color]}`}>
                      <div className="p-6 md:p-7">
                        <div className="flex items-baseline justify-between mb-4">
                          <p className="brand-panel__eyebrow">Categories</p>
                          <span className="text-[11px] text-neutral-400">
                            {cats.length} categories
                          </span>
                        </div>
                        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-1">
                          {cats.map((cat) => (
                            <li key={cat.id}>
                              <Link
                                href={`/products/${seg.slug}?category=${cat.slug}`}
                                className="group/cat brand-panel-item"
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <span className="brand-panel-dot" />
                                  <span className="truncate">{cat.name}</span>
                                  {cat.descendantCount > 0 && (
                                    <span
                                      className="inline-flex items-center px-1.5 h-4 rounded-full bg-neutral-100 text-[10px] font-bold text-neutral-500 shrink-0"
                                      title={`${cat.descendantCount} sub-categor${
                                        cat.descendantCount === 1 ? "y" : "ies"
                                      } — open the segment page to drill in`}
                                    >
                                      +{cat.descendantCount}
                                    </span>
                                  )}
                                </span>
                                <FiArrowUpRight className="text-neutral-400 group-hover/cat:translate-x-0.5 group-hover/cat:-translate-y-0.5 transition-transform shrink-0" />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
