"use client";

import dynamic from "next/dynamic";
import ViewerMessage from "./ViewerMessage";

/**
 * Client-only wrapper: pdf.js needs browser APIs (canvas, DOMMatrix), so
 * the page renderer is never server-rendered.
 */
const PdfPages = dynamic(() => import("./PdfPages"), {
  ssr: false,
  loading: () => <ViewerMessage>Loading the Technical Data Sheet…</ViewerMessage>,
});

export default function TdsPdfViewer({ file }: { file: string }) {
  return <PdfPages file={file} />;
}
