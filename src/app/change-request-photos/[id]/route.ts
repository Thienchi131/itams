import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN, ROLE_IT } from "@/modules/auth/permissions";
import { resolveChangeRequestPhotoPath } from "@/modules/asset/change-request.service";

// Ảnh bằng chứng đề xuất sửa thông tin — Admin + IT (IT chỉ xem ảnh của
// thiết bị thuộc phạm vi kho). URL không có đuôi ".jpg" (xem ghi chú ở
// handover-photos/[id]/route.ts về middleware).
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole([ROLE_ADMIN, ROLE_IT]);
  const { id } = await params;
  const photoId = Number(id);
  if (!Number.isInteger(photoId) || photoId <= 0) return new Response("Không tìm thấy ảnh.", { status: 404 });

  const photo = await prisma.assetChangeRequestPhoto.findUnique({
    where: { id: photoId },
    include: { request: { select: { asset: { select: { warehouseId: true } } } } },
  });
  if (!photo) return new Response("Không tìm thấy ảnh.", { status: 404 });
  const wh = photo.request.asset.warehouseId;
  if (user.regionWarehouseIds && (wh === null || !user.regionWarehouseIds.includes(wh))) {
    return new Response("Không tìm thấy ảnh.", { status: 404 });
  }

  let filePath: string;
  let size: number;
  try {
    filePath = resolveChangeRequestPhotoPath(photo.fileName);
    size = (await stat(filePath)).size;
  } catch {
    return new Response("Không tìm thấy file ảnh.", { status: 404 });
  }

  const webStream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
  return new Response(webStream, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(size),
      "Content-Disposition": `inline; filename="de-xuat-${photo.id}.jpg"`,
      "Cache-Control": "private, no-store",
    },
  });
}
