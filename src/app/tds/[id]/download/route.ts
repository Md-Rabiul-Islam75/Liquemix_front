import { tdsPdfResponse } from "@/lib/tds";

/** The product's newest TDS as a download named after the product. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return tdsPdfResponse(id, "attachment");
}
