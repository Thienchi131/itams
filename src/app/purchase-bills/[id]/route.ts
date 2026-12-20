import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePurchaseAccess } from "@/modules/purchase/purchase-order.service";
import { resolvePurchaseBillPath } from "@/modules/purchase/purchase-bill.service";

// Phục vụ ảnh bill phiếu order — CHỈ Admin + Purchasing (bill có giá, IT không
// xem). URL cố tình KHÔNG có đuôi ".jpg" để không lọt qua middleware.ts (xem
// ghi chú ở handover-photos/[id]/route.ts).
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requirePurchaseAccess("purchaseOrders");

  const { id } = await params;
  const billId = Number(id);
  if (!Number.isInteger(billId) || billId <= 0) {
    return new Response("Không tìm thấy ảnh.", { status: 404 });
  }

  const bill = await prisma.purchaseOrderBill.findUnique({ where: { id: billId } });
  if (!bill) return new Response("Không tìm thấy ảnh.", { status: 404 });

  let filePath: string;
  let size: number;
  try {
    filePath = resolvePurchaseBillPath(bill.fileName);
    size = (await stat(filePath)).size;
  } catch {
    return new Response("Không tìm thấy file ảnh.", { status: 404 });
  }

  const webStream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
  return new Response(webStream, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(size),
      "Content-Disposition": `inline; filename="bill-${bill.id}.jpg"`,
      "Cache-Control": "private, no-store",
    },
  });
}
