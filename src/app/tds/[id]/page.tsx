import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FiArrowRight, FiDownload, FiEye } from "react-icons/fi";
import SafeImage from "@/components/common/SafeImage";
import { fetchProductById } from "@/data/products";
import { formatDocDate, isProductId, languageName, latestTds } from "@/lib/tds";
import type { SegmentColor } from "@/types/Catalog";

/**
 * Landing page for printed QR codes: liquemix.com/tds/{productId}.
 *
 * Opened on a phone right after a scan, so it is deliberately small and
 * fast: product name and photo, the current TDS with View and Download,
 * and a link to the full product page. Always rendered live so a new TDS
 * upload is what the next scan sees.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const SEGMENT_TEXT: Record<SegmentColor, string> = {
  blue: "text-primary-700",
  orange: "text-secondary-700",
  yellow: "text-accent-700",
  green: "text-success-700",
};

const SEGMENT_TINT: Record<SegmentColor, string> = {
  blue: "from-primary-50 to-white",
  orange: "from-secondary-50 to-white",
  yellow: "from-accent-50 to-white",
  green: "from-success-50 to-white",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const product = isProductId(id) ? await fetchProductById(id) : undefined;
  return {
    title: product ? `${product.name} – Technical Data Sheet` : "Technical Data Sheet",
    description: product?.shortDescription,
    // Thin duplicate of the product page; keep it out of search results.
    robots: { index: false, follow: true },
  };
}

export default async function TdsLandingPage({ params }: Props) {
  const { id } = await params;
  if (!isProductId(id)) notFound();

  const product = await fetchProductById(id);
  // A removed or hidden product: send the scanner to the catalogue, not an error.
  if (!product) redirect("/products");

  const tds = latestTds(product);
  const image =
    product.images.find((i) => i.isPrimary) ?? product.images[0];
  const color: SegmentColor =
    product.segmentColor && product.segmentColor in SEGMENT_TEXT
      ? product.segmentColor
      : "blue";
  const productHref = product.segmentSlug
    ? `/products/${product.segmentSlug}/${product.slug}`
    : "/products";
  const meta = tds
    ? [
        tds.revision,
        languageName(tds.language),
        tds.fileSizeKb ? `${tds.fileSizeKb} KB` : "",
        formatDocDate(tds.uploadedAt) && `Updated ${formatDocDate(tds.uploadedAt)}`,
      ].filter(Boolean)
    : [];

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50">
      <header className="bg-white-base border-b border-neutral-100">
        <div className="mx-auto w-full max-w-xl px-4 h-14 flex items-center justify-between gap-3">
          <Link href="/" aria-label="LiqueMix home">
            <Image
              src="/logo/LiqueMix.png"
              alt="LiqueMix"
              width={120}
              height={38}
              priority
              className="h-8 w-auto"
            />
          </Link>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            Technical Data Sheet
          </span>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-xl px-4 py-5 space-y-5">
        {image && (
          <div
            className={`relative aspect-[16/10] max-w-full rounded-2xl overflow-hidden bg-gradient-to-br ${SEGMENT_TINT[color]}`}
          >
            <SafeImage
              src={encodeURI(image.url)}
              alt={image.alt || product.name}
              fill
              priority
              sizes="(min-width: 640px) 576px, 100vw"
              className="object-contain p-1"
            />
          </div>
        )}

        <div>
          {product.segmentName && (
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${SEGMENT_TEXT[color]}`}>
              {product.segmentName}
            </p>
          )}
          <h1 className="mt-1 text-2xl font-bold text-neutral-900 leading-tight">
            {product.name}
          </h1>
          {product.shortDescription && (
            <p className="mt-2 text-sm text-neutral-600 leading-relaxed line-clamp-3">
              {product.shortDescription}
            </p>
          )}
        </div>

        {tds ? (
          <section
            aria-labelledby="tds-heading"
            className="rounded-2xl bg-white-base border border-neutral-100 p-4 shadow-soft"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="shrink-0 w-10 h-12 rounded-md bg-primary-900 text-white-base text-[9px] font-bold flex items-end justify-center pb-1.5"
              >
                PDF
              </span>
              <div className="min-w-0">
                <h2 id="tds-heading" className="text-base font-bold text-neutral-900">
                  Technical Data Sheet
                </h2>
                {meta.length > 0 && (
                  <p className="text-xs text-neutral-500">{meta.join(" · ")}</p>
                )}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link
                href={`/tds/${id}/view`}
                className="inline-flex items-center justify-center gap-2 h-12 rounded-xl bg-success-600 text-white-base text-sm font-semibold hover:bg-success-700 transition-colors"
              >
                <FiEye aria-hidden /> View TDS
              </Link>
              <a
                href={`/tds/${id}/download`}
                className="inline-flex items-center justify-center gap-2 h-12 rounded-xl border border-neutral-200 bg-white-base text-sm font-semibold text-neutral-800 hover:border-primary-300 hover:text-primary-700 transition-colors"
              >
                <FiDownload aria-hidden /> Download PDF
              </a>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl bg-white-base border border-neutral-100 p-4 text-sm text-neutral-600">
            The Technical Data Sheet for this product is being updated. The
            product page has the latest details, or contact us for a copy.
          </section>
        )}

        <div className="flex flex-col items-center gap-3">
          <Link
            href={productHref}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-600 hover:text-primary-700"
          >
            View full product page <FiArrowRight aria-hidden />
          </Link>
          <Link
            href="/tds"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-600 hover:text-primary-700"
          >
            See all Technical Data Sheets <FiArrowRight aria-hidden />
          </Link>
        </div>
      </main>

      <footer className="py-6 text-center text-xs text-neutral-400">
        LiqueMix · liquemix.com
      </footer>
    </div>
  );
}
