import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { FaWhatsapp } from "react-icons/fa";
import { FiArrowUpRight } from "react-icons/fi";
import TdsDirectory from "@/components/tds/TdsDirectory";
import { fetchSiteSettings } from "@/data/settings";
import { whatsappUrl } from "@/lib/enquiry";
import { fetchTdsDirectory } from "@/lib/tds";

/**
 * Master QR code page: liquemix.com/tds.
 *
 * One page with every product's Technical Data Sheet, grouped by category
 * in the same order and numbering as the company profile (the master QR
 * code is printed there), with search and a category filter. View and Download reuse the single
 * product routes (/tds/{id}/view, /tds/{id}/download). Rendered live so a
 * newly uploaded TDS shows up on the next scan.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Technical Data Sheets",
  description:
    "View or download the Technical Data Sheet of every LiqueMix construction-chemical product.",
};

type Props = {
  searchParams: Promise<{ category?: string; q?: string }>;
};

export default async function TdsDirectoryPage({ searchParams }: Props) {
  const [{ category, q }, { items, groups }, settings] = await Promise.all([
    searchParams,
    fetchTdsDirectory(),
    fetchSiteSettings(),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50">
      <header className="bg-white-base border-b border-neutral-100">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <Link href="/" aria-label="LiqueMix home">
            <Image
              src="/logo/LiqueMix.png"
              alt="LiqueMix"
              width={120}
              height={38}
              priority
              className="h-8 sm:h-9 w-auto"
            />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm font-semibold text-neutral-600 hover:text-primary-700"
          >
            <span className="hidden sm:inline">Visit</span> liquemix.com <FiArrowUpRight aria-hidden />
          </Link>
        </div>
      </header>

      <div className="bg-white-base">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-6 pb-4 sm:pt-10 sm:pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary-600">
            Product documentation
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl lg:text-4xl font-bold text-neutral-900 leading-tight">
            All Technical Data Sheets
          </h1>
          <p className="mt-2 max-w-2xl text-sm sm:text-base text-neutral-600">
            {items.length} products, numbered as in our company profile. Search
            or pick a category, then view the TDS on screen or download the PDF.
          </p>
        </div>
      </div>

      <main className="flex-1">
        {items.length === 0 ? (
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-12 text-center text-neutral-600">
            The Technical Data Sheets are being updated. Please try again in a
            few minutes, or browse the{" "}
            <Link href="/products" className="font-semibold text-primary-600">
              product catalogue
            </Link>
            .
          </div>
        ) : (
          <TdsDirectory
            items={items}
            groups={groups}
            initialCategory={category ?? ""}
            initialQuery={q ?? ""}
          />
        )}
      </main>

      <footer className="border-t border-neutral-100 bg-white-base">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-neutral-600">
          <p>Can&apos;t find a product, or need help choosing?</p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <a
              href={whatsappUrl("Hello LiqueMix, I need help with a Technical Data Sheet.", settings)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 font-semibold text-[#1ea355] hover:text-[#178a47]"
            >
              <FaWhatsapp aria-hidden className="text-base" /> Ask on WhatsApp
            </a>
            <Link href="/products" className="font-semibold text-primary-600 hover:text-primary-700">
              Product catalogue
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
