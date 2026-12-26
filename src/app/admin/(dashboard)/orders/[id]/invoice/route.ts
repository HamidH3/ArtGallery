import { renderInvoicePdf } from "@/lib/shop/invoice-pdf";
import type { Order } from "@/lib/shop/orders";
import { requireAdmin } from "@/lib/supabase/server";

/** The invoice PDF for one paid order, for the dashboard's Orders tab. Admins only. */
export const maxDuration = 30;

export async function GET(_request: Request, ctx: RouteContext<"/admin/orders/[id]/invoice">) {
  let supabase;
  try {
    supabase = await requireAdmin();
  } catch {
    return new Response("Not allowed", { status: 403 });
  }
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const { data } = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
  const order = data as Order | null;
  if (!order || order.status !== "paid" || !order.invoice_number) return new Response("No invoice for this order", { status: 404 });

  let pdf: Buffer | null = null;
  if (order.invoice_path) {
    const { data: file } = await supabase.storage.from("invoices").download(order.invoice_path);
    if (file) pdf = Buffer.from(await file.arrayBuffer());
  }
  pdf ??= await renderInvoicePdf(order);

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Invoice ${order.invoice_number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
