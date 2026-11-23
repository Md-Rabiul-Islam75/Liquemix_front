import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FiArrowLeft, FiDownload } from "react-icons/fi";
import TdsPdfViewer from "@/components/tds/TdsPdfViewer";
import { fetchProductById } from "@/data/products";
import { isProductId, latestTds } from "@/lib/tds";

/**
 * In-page TDS viewer. Renders the PDF pages inside the website, because
 * many Android browsers download a plain PDF link instead of showing it.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const product = isProductId(id) ? await fetchProductById(id) : undefined;
  return {
    title: product ? `${product.name} – Technical Data Sheet` : "Technical Data Sheet",
    robots: { index: false, follow: true },
  };
}

export default async function TdsViewPage({ params }: Props) {
  const { id } = await params;
  if (!isProductId(id)) notFound();

  const product = await fetchProductById(id);
  if (!product || !latestTds(product)) redirect(`/tds/${id}`);

  return (
    <div className="min-h-screen flex flex-col bg-neutral-200">
      <header className="sticky top-0 z-10 bg-white-base border-b border-neutral-200">
        <div className="mx-auto w-full max-w-3xl px-3 h-14 flex items-center justify-between gap-3">
          <Link
            href={`/tds/${id}`}
            className="inline-flex items-center gap-2 min-w-0 text-sm font-semibold text-neutral-800 hover:text-primary-700"
          >
            <FiArrowLeft aria-hidden className="shrink-0" />
            <span className="truncate">{product.name}</span>
          </Link>
          <a
            href={`/tds/${id}/download`}
            className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-success-600 text-white-base text-sm font-semibold hover:bg-success-700"
          >
            <FiDownload aria-hidden /> Download
          </a>
        </div>
      </header>
      <main className="flex-1">
        <TdsPdfViewer file={`/tds/${id}/file`} />
      </main>
    </div>
  );
}
