import { tdsPdfResponse } from "@/lib/tds";

/** The product's newest TDS, served inline from this origin (used by the in-page viewer). */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return tdsPdfResponse(id, "inline");
}
