"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import ViewerMessage from "./ViewerMessage";

// Bundled worker, served from this site (no third-party CDN).
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

/**
 * Renders every page of a PDF at the width of the screen. Text and link
 * layers are skipped: this is a reading view, and Download gives the
 * full PDF with selectable text.
 */
export default function PdfPages({ file }: { file: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>(0);
  const [numPages, setNumPages] = useState(0);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setWidth(Math.floor(el.getBoundingClientRect().width));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="mx-auto w-full max-w-3xl px-2 py-3 sm:px-4 sm:py-5">
      <div ref={boxRef} className="w-full">
        <Document
          file={file}
          onLoadSuccess={({ numPages: n }) => setNumPages(n)}
          loading={<ViewerMessage>Loading the Technical Data Sheet…</ViewerMessage>}
          error={
            <ViewerMessage>
              The Technical Data Sheet could not be shown here.{" "}
              <a href={file} className="font-semibold text-primary-600 underline">
                Open the PDF
              </a>
            </ViewerMessage>
          }
        >
          {width > 0 &&
            Array.from({ length: numPages }, (_, i) => (
              <Page
                key={i}
                pageNumber={i + 1}
                width={width}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                className="mb-3 overflow-hidden rounded-sm bg-white-base shadow-md"
                loading={
                  <div
                    className="mb-3 bg-white-base"
                    style={{ height: Math.round(width * 1.294) }}
                  />
                }
              />
            ))}
        </Document>
      </div>
    </div>
  );
}
