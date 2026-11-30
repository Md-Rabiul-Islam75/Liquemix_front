#!/usr/bin/env node
/**
 * TDS QR code package for the company profile designer.
 *
 *   node scripts/export-tds-qr.mjs [--api https://liquemix.com] [--site https://liquemix.com] [--out qr-export]
 *
 * For every published product it writes:
 *   <out>/SVG/<Product name>.svg   vector, imports at 30 mm, LiqueMix mark in the centre
 *   <out>/PNG/<Product name>.png   2000 x 2000 px, 300 dpi, white background
 *   <out>/QR-Code-Mapping.csv      product, link and file names, plus QA columns (opens in Excel)
 *   <out>/README.txt               placement rules for the designer
 *
 * Each code holds the permanent link <site>/tds/<productId>. The ID never
 * changes, so printed codes keep working when a TDS is re-uploaded or a
 * product is renamed. Never delete and re-create a product after its code
 * has been printed: the new product gets a new ID.
 *
 * Error correction level H (about 30%) leaves room for the centre mark and
 * for dust or scuffs on printed material.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const API = arg("api", "https://liquemix.com").replace(/\/+$/, "");
const SITE = arg("site", "https://liquemix.com").replace(/\/+$/, "");
const OUT = path.resolve(arg("out", path.join(ROOT, "qr-export")));
const PNG_SIZE = 2000;
const QUIET_ZONE = 4; // modules of white border, as the QR standard requires

/**
 * Product names exactly as the client's company profile spells them
 * (client folder list, 22 Nov 2026). File names follow these so the
 * designer can match each code to its product without guessing.
 * Products not listed here fall back to their website name.
 */
const PROFILE_NAMES = {
  5: "Lique Latex Bond SBR",
  6: "Lique_Hydro-Guard 3x (Part- A & B)",
  7: "LIQUE ACRO-GUARD",
  8: "Lique Plastorix -500",
  9: "Lique- ShutterLube",
  10: "Lique Fix MT-30",
  11: "Lique MicroCrete me 55 D",
  12: "Lique Precision Grout PG70",
  13: "LIQUE RETENTRA WS-50",
  14: "Lique Cement Remover",
  15: "Crystal-Flex-Skim",
  16: "Lique AquaCore wp - 1000",
  17: "Lique Castique PS-300",
  18: "Lique Cure-E25",
  19: "Lique hardX",
  20: "Lique Pump Primer",
  21: "Lique Restoration GP40 D",
  22: "Lique Silica X-1000",
  23: "Crystal-Flex-Skim (Pest)",
  24: "Floor Leveler",
  25: "Lique Block Save P 1133",
  26: "Lique Castonix BS-60",
  27: "Lique Dry-core",
  28: "Lique Expand 202",
  29: "Lique GrindX-333",
  30: "Lique GrindX-555",
  31: "Lique Hydro-PU6X",
  32: "Lique PCE Mix - RG2611",
  33: "Lique Pest",
  34: "Lique Rust fix",
};

/**
 * Codes that are not tied to one product (client request, 30 Nov 2026).
 * They are listed first in the mapping sheet.
 */
const EXTRA_CODES = [
  { name: "LiqueMix All TDS", path: "/tds", opens: "All Technical Data Sheets (master code)" },
  { name: "LiqueMix Website", path: "", opens: "Website homepage" },
];

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  const json = await res.json();
  if (json.status !== "success") throw new Error(`${url} → ${json.message ?? "non-success"}`);
  return json.data;
}

/** Module grid as one SVG path, with the centre cleared for the mark. */
function qrGeometry(text) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "H" });
  const n = qr.modules.size;
  const size = n + QUIET_ZONE * 2;
  let k = Math.round(n * 0.24);
  if (k % 2 === 0) k += 1;
  const hs = (n - k) / 2;
  const he = hs + k;
  let d = "";
  for (let r = 0; r < n; r++) {
    let run = 0;
    let start = 0;
    for (let c = 0; c <= n; c++) {
      const inHole = r >= hs && r < he && c >= hs && c < he;
      const on = c < n && !inHole && qr.modules.get(r, c) === 1;
      if (on) {
        if (!run) start = c;
        run++;
      } else if (run) {
        d += `M${start + QUIET_ZONE} ${r + QUIET_ZONE}h${run}v1h-${run}z`;
        run = 0;
      }
    }
  }
  const pad = 0.55;
  return { n, size, d, markX: hs + QUIET_ZONE + pad, markW: k - pad * 2 };
}

function svgMarkup(g, { width, height, markDataUri }) {
  const mark = markDataUri
    ? `<image x="${g.markX}" y="${g.markX}" width="${g.markW}" height="${g.markW}" href="${markDataUri}" xlink:href="${markDataUri}" preserveAspectRatio="xMidYMid meet"/>`
    : "";
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${width}" height="${height}" viewBox="0 0 ${g.size} ${g.size}">` +
    `<rect width="${g.size}" height="${g.size}" fill="#ffffff"/>` +
    `<path d="${g.d}" fill="#0f1320" shape-rendering="crispEdges"/>` +
    mark +
    `</svg>\n`
  );
}

/** Writes <name>.svg (vector, opens at 30 mm) and <name>.png (2000 px, 300 dpi). */
async function writeCode(name, link, markPng, markDataUri) {
  const g = qrGeometry(link);
  await fs.writeFile(
    path.join(OUT, "SVG", `${name}.svg`),
    svgMarkup(g, { width: "30mm", height: "30mm", markDataUri })
  );
  // PNG: render the modules at full size, then place the mark in the centre.
  const modulesPng = await sharp(Buffer.from(svgMarkup(g, { width: PNG_SIZE, height: PNG_SIZE })))
    .resize(PNG_SIZE, PNG_SIZE)
    .png()
    .toBuffer();
  const markPx = Math.round((g.markW / g.size) * PNG_SIZE);
  const markPos = Math.round((g.markX / g.size) * PNG_SIZE);
  const markResized = await sharp(markPng)
    .resize(markPx, markPx, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .toBuffer();
  await sharp(modulesPng)
    .composite([{ input: markResized, left: markPos, top: markPos }])
    .flatten({ background: "#ffffff" })
    .withMetadata({ density: 300 })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, "PNG", `${name}.png`));
  return g;
}

function safeFileName(name) {
  return name.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim();
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const markPng = await fs.readFile(path.join(ROOT, "public/logo/liquemix-mark.png"));
  const markDataUri = `data:image/png;base64,${markPng.toString("base64")}`;

  const list = await getJson(`${API}/api/v1/catalog/products?page=1&size=100`);
  const products = (list.items ?? []).slice().sort((a, b) => a.id - b.id);
  if (products.length === 0) throw new Error("No published products returned by the API.");

  await fs.mkdir(path.join(OUT, "SVG"), { recursive: true });
  await fs.mkdir(path.join(OUT, "PNG"), { recursive: true });

  const rows = [];
  const warnings = [];
  for (const p of products) {
    const full = await getJson(`${API}/api/v1/catalog/products/${encodeURIComponent(p.slug)}`);
    const tds = (full.documents ?? [])
      .filter((d) => d.type === "TDS")
      .sort((a, b) => (b.uploadedAt ?? "").localeCompare(a.uploadedAt ?? ""))[0];
    const profileName = PROFILE_NAMES[p.id];
    if (!profileName) warnings.push(`Not in the profile list, used website name: ${p.name} (ID ${p.id})`);
    if (!tds) warnings.push(`No TDS uploaded yet: ${p.name} (ID ${p.id}); the code still works`);

    const name = safeFileName(profileName ?? p.name);
    const link = `${SITE}/tds/${p.id}`;
    const g = await writeCode(name, link, markPng, markDataUri);

    rows.push({
      name: profileName ?? p.name,
      website: p.name,
      id: p.id,
      link,
      svg: `${name}.svg`,
      png: `${name}.png`,
      grid: `${g.n} x ${g.n}`,
      tds: tds ? tds.revision ?? "yes" : "MISSING",
      updated: tds?.uploadedAt ?? "",
    });
    console.log(`✓ ${String(p.id).padStart(3)}  ${name}`);
  }

  rows.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

  const extraRows = [];
  for (const x of EXTRA_CODES) {
    const link = `${SITE}${x.path}`;
    const g = await writeCode(x.name, link, markPng, markDataUri);
    extraRows.push({ name: x.name, website: x.opens, id: "", link, svg: `${x.name}.svg`, png: `${x.name}.png`, grid: `${g.n} x ${g.n}`, tds: "", updated: "" });
    console.log(`✓   -  ${x.name}`);
  }
  const allRows = [...extraRows, ...rows];

  const header = [
    "No.", "Name (profile)", "Opens on the website", "Product ID", "QR link",
    "SVG file", "PNG file", "QR grid", "TDS revision", "TDS uploaded",
    "Scanned on iPhone", "Scanned on Android", "Correct TDS opens",
  ];
  const csv = [
    header,
    ...allRows.map((r, i) => [i + 1, r.name, r.website, r.id, r.link, r.svg, r.png, r.grid, r.tds, r.updated, "", "", ""]),
  ]
    .map((line) => line.map(csvCell).join(","))
    .join("\r\n");
  await fs.writeFile(path.join(OUT, "QR-Code-Mapping.csv"), "﻿" + csv + "\r\n");

  await fs.writeFile(
    path.join(OUT, "README.txt"),
    [
      "LiqueMix TDS QR codes",
      "=====================",
      "",
      `${rows.length} product codes. Each opens that product's Technical Data Sheet page on liquemix.com.`,
      "Two more codes:",
      "- LiqueMix All TDS: opens every product's Technical Data Sheet (liquemix.com/tds).",
      "  Suggested place: product overview page or inside front cover, with 'Scan for all Technical Data Sheets'.",
      "- LiqueMix Website: opens the homepage (liquemix.com).",
      "  Suggested place: back cover or contact page, with 'Visit our website'.",
      "QR-Code-Mapping.csv lists every code, its link and its files.",
      "",
      "Placement rules",
      "- Size: at least 20 mm wide in the profile, 25 mm recommended. The size includes the white border.",
      "- Keep the white border that is built into each file. Do not crop it.",
      "- Scale proportionally only. Never stretch, skew or rotate.",
      "- Keep the code dark on white or a very light background. Do not recolour or invert it.",
      "- Do not place a code over photos, gradients or patterns.",
      "- Use the SVG files for print. Use PNG only where SVG is not supported.",
      "- Place each code next to its own product. Check the file name against the product name.",
      "",
      "Before printing, scan every code on the proof with an iPhone and an Android phone.",
      "",
    ].join("\r\n")
  );

  console.log(`\n${allRows.length} codes written to ${OUT} (${rows.length} products + ${extraRows.length} extra)`);
  if (warnings.length) console.log("\nCheck:\n- " + warnings.join("\n- "));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
