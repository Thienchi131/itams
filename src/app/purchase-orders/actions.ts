"use server";

import { redirect } from "next/navigation";
import { Prisma, PurchaseItemType, PurchaseOrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withFlash } from "@/lib/flash";
import { createAuditLog } from "@/modules/audit/audit-log.service";
import {
  canCancelPurchaseOrder,
  canEditPurchaseOrder,
  computeEntryDueAt,
  normalizePurchaseCurrency,
  parsePurchaseLines,
  statusAfterProgress,
  type PurchaseLineInput,
} from "@/modules/purchase/purchase-order.helpers";
import {
  generatePurchaseOrderNo,
  requirePurchaseAccess,
} from "@/modules/purchase/purchase-order.service";
import { extractHandoverPhotos } from "@/modules/asset/handover-photo.service";
import {
  PURCHASE_BILL_MAX_COUNT,
  removePurchaseBillFiles,
  savePurchaseBillFiles,
} from "@/modules/purchase/purchase-bill.service";

// Thao tác phía THU MUA (Admin + Purchasing, theo công tắc Cài đặt > Order
// hàng). Mọi chuyển trạng thái đều khoá dòng PurchaseOrder (FOR UPDATE) và
// kiểm lại trạng thái bên trong transaction — 2 người bấm cùng lúc không làm
// sai trạng thái.

export type PurchaseFormState = { error: string } | null;

class PurchaseActionError extends Error {}

function parseDateOnly(raw: FormDataEntryValue | null): Date | null | "invalid" {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "invalid";
  const date = new Date(`${text}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? "invalid" : date;
}

async function lockOrder(tx: Prisma.TransactionClient, orderId: number) {
  await tx.$executeRaw`SELECT 1 FROM "PurchaseOrder" WHERE "id" = ${orderId} FOR UPDATE`;
  const order = await tx.purchaseOrder.findUnique({
    where: { id: orderId },
    include: { lines: true },
  });
  if (!order) throw new PurchaseActionError("Không tìm thấy phiếu order, vui lòng tải lại trang.");
  return order;
}

/** Tạo mới hoặc sửa phiếu (Nháp / Đã đặt / Cần sửa). */
export async function savePurchaseOrderAction(
  _prev: PurchaseFormState,
  formData: FormData
): Promise<PurchaseFormState> {
  const currentUser = await requirePurchaseAccess("purchaseOrders");

  const orderIdRaw = Number(formData.get("orderId"));
  const orderId = Number.isInteger(orderIdRaw) && orderIdRaw > 0 ? orderIdRaw : null;
  const vendorName = String(formData.get("vendorName") || "").trim().slice(0, 200);
  const currencyRaw = String(formData.get("currency") || "");
  const note = String(formData.get("note") || "").trim().slice(0, 2000);
  const expectedDate = parseDateOnly(formData.get("expectedDate"));

  // Mã cũ ngoài danh sách chỉ giữ được khi sửa đúng phiếu đang mang mã đó.
  const previousCurrency = orderId
    ? (await prisma.purchaseOrder.findUnique({ where: { id: orderId }, select: { currency: true } }))?.currency ?? null
    : null;
  const currency = normalizePurchaseCurrency(currencyRaw, previousCurrency);
  if (currency === "invalid") {
    return { error: "Tiền tệ không hợp lệ — chọn trong danh sách." };
  }

  if (expectedDate === "invalid") {
    return { error: "Ngày dự kiến hàng về không hợp lệ." };
  }

  const parsed = parsePurchaseLines(String(formData.get("linesJson") || "[]"));
  if (!parsed.ok) return { error: parsed.error };
  const lines = parsed.lines;

  // Kho nhận: phải tồn tại + nằm trong phạm vi kho của người lên phiếu.
  const warehouseIds = [...new Set(lines.map((line) => line.warehouseId))];
  const warehouses = await prisma.warehouse.findMany({
    where: { id: { in: warehouseIds } },
    select: { id: true, code: true, name: true },
  });
  const warehouseById = new Map(warehouses.map((w) => [w.id, w]));
  for (const id of warehouseIds) {
    if (!warehouseById.has(id)) return { error: "Có kho nhận không tồn tại, vui lòng tải lại trang." };
    if (currentUser.regionWarehouseIds && !currentUser.regionWarehouseIds.includes(id)) {
      return { error: "Có kho nhận không thuộc phạm vi bạn được phân quyền." };
    }
  }

  const modelIds = [...new Set(lines.map((line) => line.modelId).filter((id): id is number => id !== null))];
  const models = await prisma.assetModel.findMany({
    where: { id: { in: modelIds } },
    select: { id: true, brand: true, modelName: true },
  });
  const modelById = new Map(models.map((m) => [m.id, m]));
  for (const id of modelIds) {
    if (!modelById.has(id)) return { error: "Có Model không tồn tại (có thể vừa bị xoá/gộp), vui lòng chọn lại." };
  }

  function lineData(line: PurchaseLineInput) {
    const warehouse = warehouseById.get(line.warehouseId)!;
    const model = line.modelId ? modelById.get(line.modelId)! : null;
    return {
      itemType: line.itemType === "SUPPLY" ? PurchaseItemType.SUPPLY : PurchaseItemType.ASSET,
      modelId: model ? model.id : null,
      itemLabel: model ? `${model.brand} ${model.modelName}`.trim() : line.supplyName,
      unit: line.itemType === "SUPPLY" ? line.unit : null,
      warehouseId: warehouse.id,
      warehouseLabel: `${warehouse.code} - ${warehouse.name}`,
      quantity: line.quantity,
      unitPrice: line.unitPrice !== null ? new Prisma.Decimal(line.unitPrice) : null,
      warrantyMonths: line.itemType === "ASSET" ? line.warrantyMonths : null,
      note: line.note || null,
    };
  }

  const header = {
    vendorName: vendorName || null,
    currency: currency || null,
    expectedDate,
    note: note || null,
  };

  let savedId: number;

  try {
    if (orderId === null) {
      // Thử lại khi trùng số phiếu (2 người tạo cùng lúc trong ngày).
      let created: { id: number; orderNo: string } | null = null;
      for (let attempt = 0; attempt < 5 && !created; attempt++) {
        try {
          created = await prisma.$transaction(async (tx) => {
            const orderNo = await generatePurchaseOrderNo(tx);
            return tx.purchaseOrder.create({
              data: {
                ...header,
                orderNo,
                createdBy: currentUser.fullName,
                lines: { create: lines.map(lineData) },
              },
              select: { id: true, orderNo: true },
            });
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
          throw error;
        }
      }
      if (!created) return { error: "Không tạo được số phiếu, vui lòng thử lại." };
      savedId = created.id;

      await createAuditLog({
        actorName: currentUser.fullName,
        action: "Tạo phiếu order",
        targetType: "PurchaseOrder",
        targetId: created.id,
        detail: `${created.orderNo} — ${lines.length} dòng`,
      });
    } else {
      const orderNo = await prisma.$transaction(async (tx) => {
        const order = await lockOrder(tx, orderId);
        if (!canEditPurchaseOrder(order.status)) {
          throw new PurchaseActionError("Phiếu ở trạng thái này không sửa được nữa.");
        }

        const existingById = new Map(order.lines.map((line) => [line.id, line]));
        const keptIds = new Set<number>();

        for (const line of lines) {
          const data = lineData(line);
          if (line.id === null) {
            // Thêm dòng khi hàng đã về (VD hàng thay thế NCC đổi mã) -> kho có
            // 2 ngày để nhập, tính từ lúc thêm.
            const receiving =
              order.status === PurchaseOrderStatus.RECEIVED || order.status === PurchaseOrderStatus.NEEDS_FIX;
            await tx.purchaseOrderLine.create({
              data: { ...data, purchaseOrderId: order.id, entryDueAt: receiving ? computeEntryDueAt() : null },
            });
            continue;
          }

          const existing = existingById.get(line.id);
          if (!existing) {
            throw new PurchaseActionError("Có dòng hàng không còn tồn tại, vui lòng tải lại trang.");
          }
          keptIds.add(existing.id);

          // Dòng kho đã nhập một phần: KHÔNG đổi loại/model/vật tư/kho, số
          // lượng không nhỏ hơn số đã nhập (đã thành thiết bị/tồn kho thật).
          if (existing.doneQty > 0) {
            if (
              existing.itemType !== data.itemType ||
              existing.modelId !== data.modelId ||
              existing.warehouseId !== data.warehouseId ||
              (data.itemType === PurchaseItemType.SUPPLY && existing.itemLabel !== data.itemLabel)
            ) {
              throw new PurchaseActionError(
                `Dòng "${existing.itemLabel}" kho đã nhập ${existing.doneQty} — không đổi được hàng/kho, chỉ sửa được số lượng, giá, ghi chú.`
              );
            }
            if (data.quantity < existing.doneQty) {
              throw new PurchaseActionError(
                `Dòng "${existing.itemLabel}": số lượng không được nhỏ hơn số kho đã nhập (${existing.doneQty}).`
              );
            }
          }

          await tx.purchaseOrderLine.update({ where: { id: existing.id }, data });
        }

        for (const existing of order.lines) {
          if (keptIds.has(existing.id)) continue;
          // Dòng đã huỷ (cancelledQty > 0) không hiện trên form sửa — giữ nguyên.
          if (existing.cancelledQty > 0) continue;
          if (existing.doneQty > 0) {
            throw new PurchaseActionError(
              `Không xoá được dòng "${existing.itemLabel}" vì kho đã nhập ${existing.doneQty}.`
            );
          }
          await tx.purchaseOrderLine.delete({ where: { id: existing.id } });
        }

        await tx.purchaseOrder.update({ where: { id: order.id }, data: header });
        return order.orderNo;
      });
      savedId = orderId;

      await createAuditLog({
        actorName: currentUser.fullName,
        action: "Sửa phiếu order",
        targetType: "PurchaseOrder",
        targetId: orderId,
        detail: `${orderNo} — ${lines.length} dòng`,
      });
    }
  } catch (error) {
    if (error instanceof PurchaseActionError) return { error: error.message };
    throw error;
  }

  redirect(withFlash(`/purchase-orders/${savedId}`, orderId ? "purchase_order_updated" : "purchase_order_created"));
}

type TransitionResult = { ok: true; orderNo: string } | { ok: false; error: string };

async function runTransition(
  orderId: number,
  apply: (
    tx: Prisma.TransactionClient,
    order: Awaited<ReturnType<typeof lockOrder>>
  ) => Promise<void>
): Promise<TransitionResult> {
  try {
    const orderNo = await prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, orderId);
      await apply(tx, order);
      return order.orderNo;
    });
    return { ok: true, orderNo };
  } catch (error) {
    if (error instanceof PurchaseActionError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Lý do huỷ bắt buộc (≥5 ký tự, tối đa 500). */
function readReason(formData: FormData): string | null {
  const reason = String(formData.get("reason") || "").trim().slice(0, 500);
  return reason.length >= 5 ? reason : null;
}

function readOrderId(formData: FormData): number {
  const id = Number(formData.get("orderId"));
  if (!Number.isInteger(id) || id <= 0) redirect("/purchase-orders");
  return id;
}

/** Quay về trang danh sách nếu bấm từ đó (chỉ nhận đường dẫn /purchase-orders...). */
function afterUrl(formData: FormData, orderId: number): string {
  const returnTo = String(formData.get("returnTo") || "");
  return /^\/purchase-orders(\?[\w=&%-]*)?$/.test(returnTo) ? returnTo : `/purchase-orders/${orderId}`;
}

function backWithError(orderId: number, message: string): never {
  redirect(`/purchase-orders/${orderId}?error=${encodeURIComponent(message)}`);
}

/** Nháp -> Đã đặt hàng. */
export async function placePurchaseOrderAction(formData: FormData) {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const orderId = readOrderId(formData);

  const result = await runTransition(orderId, async (tx, order) => {
    if (order.status !== PurchaseOrderStatus.DRAFT) {
      throw new PurchaseActionError("Chỉ phiếu Nháp mới bấm Đặt hàng được.");
    }
    if (order.lines.length === 0) throw new PurchaseActionError("Phiếu chưa có dòng hàng nào.");
    await tx.purchaseOrder.update({
      where: { id: order.id },
      data: { status: PurchaseOrderStatus.ORDERED, orderedAt: new Date(), orderedBy: currentUser.fullName },
    });
  });
  if (!result.ok) backWithError(orderId, result.error);

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Đặt hàng (phiếu order)",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: result.orderNo,
  });
  redirect(withFlash(afterUrl(formData, orderId), "purchase_order_placed"));
}

/**
 * Đã đặt -> Đã nhận hàng: BẮT BUỘC kèm ảnh bill/hoá đơn (chụp hoặc tải lên,
 * đã nén JPEG ở trình duyệt). Lúc này IT các kho mới thấy hàng để nhập.
 */
export async function receivePurchaseOrderAction(
  _prev: PurchaseFormState,
  formData: FormData
): Promise<PurchaseFormState> {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const orderId = Number(formData.get("orderId"));
  if (!Number.isInteger(orderId) || orderId <= 0) return { error: "Phiếu không hợp lệ." };

  const photos = await extractHandoverPhotos(formData, PURCHASE_BILL_MAX_COUNT);
  if (!photos.ok) return { error: photos.error.replace("lượt bàn giao", "phiếu") };
  if (photos.buffers.length === 0) {
    return { error: "Vui lòng chụp hoặc tải lên ít nhất 1 ảnh bill / hoá đơn." };
  }

  let saved: { fileName: string; sizeBytes: number }[];
  try {
    saved = await savePurchaseBillFiles(photos.buffers);
  } catch (error) {
    console.error("PURCHASE_BILL_SAVE_ERROR:", error);
    return { error: "Không lưu được ảnh bill (lỗi lưu trữ trên server) — vui lòng thử lại hoặc báo Admin." };
  }

  let result: TransitionResult;
  try {
    result = await runTransition(orderId, async (tx, order) => {
      if (order.status !== PurchaseOrderStatus.ORDERED) {
        throw new PurchaseActionError("Chỉ phiếu Đã đặt hàng mới xác nhận nhận hàng được.");
      }
      if (order.lines.length === 0) throw new PurchaseActionError("Phiếu chưa có dòng hàng nào.");
      if (order.lines.some((line) => line.warehouseId === null)) {
        throw new PurchaseActionError("Có dòng mà kho nhận đã bị xoá — sửa phiếu chọn lại kho trước.");
      }
      // Hạn IT nhập S/N: 2 ngày kể từ bây giờ (quá hạn -> khoá các trang khác).
      await tx.purchaseOrderLine.updateMany({
        where: { purchaseOrderId: order.id },
        data: { entryDueAt: computeEntryDueAt() },
      });
      await tx.purchaseOrderBill.createMany({
        data: saved.map((file) => ({
          purchaseOrderId: order.id,
          fileName: file.fileName,
          sizeBytes: file.sizeBytes,
          uploadedBy: currentUser.fullName,
        })),
      });
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: PurchaseOrderStatus.RECEIVED, receivedAt: new Date(), receivedBy: currentUser.fullName },
      });
    });
  } catch (error) {
    await removePurchaseBillFiles(saved.map((file) => file.fileName));
    throw error;
  }
  if (!result.ok) {
    await removePurchaseBillFiles(saved.map((file) => file.fileName));
    return { error: result.error };
  }

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Xác nhận đã nhận hàng (phiếu order)",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: `${result.orderNo} — ${saved.length} ảnh bill`,
  });
  redirect(withFlash(afterUrl(formData, orderId), "purchase_order_received"));
}

/** Cần sửa -> gửi lại cho kho (xoá ghi chú sai lệch). */
export async function resubmitPurchaseOrderAction(formData: FormData) {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const orderId = readOrderId(formData);

  const result = await runTransition(orderId, async (tx, order) => {
    if (order.status !== PurchaseOrderStatus.NEEDS_FIX) {
      throw new PurchaseActionError("Phiếu không ở trạng thái Cần sửa.");
    }
    if (order.lines.some((line) => line.warehouseId === null)) {
      throw new PurchaseActionError("Có dòng mà kho nhận đã bị xoá — sửa phiếu chọn lại kho trước.");
    }
    // Dòng vừa sửa xong được tính lại hạn 2 ngày cho kho.
    await tx.purchaseOrderLine.updateMany({
      where: { purchaseOrderId: order.id, issueNote: { not: null } },
      data: { entryDueAt: computeEntryDueAt() },
    });
    await tx.purchaseOrderLine.updateMany({
      where: { purchaseOrderId: order.id },
      data: { issueNote: null, issueReportedBy: null, issueReportedAt: null },
    });
    const next = statusAfterProgress(
      PurchaseOrderStatus.NEEDS_FIX,
      order.lines.map((line) => ({ ...line, issueNote: null }))
    );
    await tx.purchaseOrder.update({
      where: { id: order.id },
      data: {
        status: next,
        completedAt: next === PurchaseOrderStatus.COMPLETED ? new Date() : null,
      },
    });
  });
  if (!result.ok) backWithError(orderId, result.error);

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Gửi lại phiếu order cho kho (đã sửa sai lệch)",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: result.orderNo,
  });
  redirect(withFlash(`/purchase-orders/${orderId}`, "purchase_order_resubmitted"));
}

/** Gửi lại cho kho ĐÚNG 1 dòng đã sửa (sai lệch tính theo từng dòng). */
export async function resubmitPurchaseLineAction(formData: FormData) {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const orderId = readOrderId(formData);
  const lineId = Number(formData.get("lineId"));
  if (!Number.isInteger(lineId) || lineId <= 0) backWithError(orderId, "Dòng hàng không hợp lệ.");

  let label = "";
  const result = await runTransition(orderId, async (tx, order) => {
    const line = order.lines.find((item) => item.id === lineId);
    if (!line || !line.issueNote) throw new PurchaseActionError("Dòng này không có sai lệch cần gửi lại.");
    if (line.warehouseId === null) {
      throw new PurchaseActionError("Kho nhận của dòng này đã bị xoá — sửa phiếu chọn lại kho trước.");
    }
    label = line.itemLabel;
    await tx.purchaseOrderLine.update({
      where: { id: line.id },
      // Tính lại hạn 2 ngày cho kho kể từ lúc gửi lại.
      data: { issueNote: null, issueReportedBy: null, issueReportedAt: null, entryDueAt: computeEntryDueAt() },
    });
    const next = statusAfterProgress(
      order.status,
      order.lines.map((item) => (item.id === line.id ? { ...item, issueNote: null } : item))
    );
    if (next !== order.status) {
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: next, completedAt: next === PurchaseOrderStatus.COMPLETED ? new Date() : null },
      });
    }
  });
  if (!result.ok) backWithError(orderId, result.error);

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Gửi lại dòng order cho kho (đã sửa sai lệch)",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: `${result.orderNo}: ${label}`,
  });
  redirect(withFlash(`/purchase-orders/${orderId}`, "purchase_order_resubmitted"));
}

/**
 * Huỷ PHẦN CHƯA NHẬP của 1 dòng khi hàng đã về (NCC đổi mã, giao thiếu không
 * bù...). Không xoá dòng: quantity giảm về số kho đã nhập, ghi lại số đã huỷ
 * + ai huỷ. Cần hàng thay thế thì "Sửa phiếu" thêm dòng mới TRƯỚC khi huỷ
 * (phiếu hết sai lệch sẽ về Chờ kho nhập / Hoàn tất và khoá sửa).
 */
export async function cancelPurchaseLineAction(formData: FormData) {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const orderId = readOrderId(formData);
  const lineId = Number(formData.get("lineId"));
  if (!Number.isInteger(lineId) || lineId <= 0) backWithError(orderId, "Dòng hàng không hợp lệ.");
  const reason = readReason(formData);
  if (!reason) backWithError(orderId, "Vui lòng nhập lý do huỷ (ít nhất 5 ký tự).");

  let detail = "";
  const result = await runTransition(orderId, async (tx, order) => {
    if (order.status !== PurchaseOrderStatus.RECEIVED && order.status !== PurchaseOrderStatus.NEEDS_FIX) {
      throw new PurchaseActionError("Chỉ huỷ từng dòng được khi hàng đã về (chờ kho nhập / cần sửa).");
    }
    const line = order.lines.find((item) => item.id === lineId);
    if (!line) throw new PurchaseActionError("Dòng hàng không còn tồn tại.");
    const cancelQty = line.quantity - line.doneQty;
    if (cancelQty <= 0) throw new PurchaseActionError("Dòng này đã nhập đủ — không còn gì để huỷ.");

    detail = `${line.itemLabel}: huỷ ${cancelQty}${line.doneQty > 0 ? ` (giữ ${line.doneQty} đã nhập)` : ""} — Lý do: ${reason}${
      line.issueNote ? ` — kho báo: ${line.issueNote}` : ""
    }`;
    await tx.purchaseOrderLine.update({
      where: { id: line.id },
      data: {
        quantity: line.doneQty,
        cancelledQty: { increment: cancelQty },
        cancelledAt: new Date(),
        cancelledBy: currentUser.fullName,
        cancelReason: reason,
        issueNote: null,
        issueReportedBy: null,
        issueReportedAt: null,
      },
    });

    const lines = order.lines.map((item) =>
      item.id === line.id ? { ...item, quantity: line.doneQty, issueNote: null } : item
    );
    // Mọi dòng đều bị huỷ hết, chưa nhập gì -> huỷ luôn phiếu.
    const nothingReceived = lines.every((item) => item.quantity === 0);
    const next = nothingReceived ? PurchaseOrderStatus.CANCELLED : statusAfterProgress(order.status, lines);
    if (next !== order.status) {
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data:
          next === PurchaseOrderStatus.CANCELLED
            ? {
                status: next,
                cancelledAt: new Date(),
                cancelledBy: currentUser.fullName,
                cancelReason: `Huỷ hết các dòng — ${reason}`,
              }
            : { status: next, completedAt: next === PurchaseOrderStatus.COMPLETED ? new Date() : null },
      });
    }
  });
  if (!result.ok) backWithError(orderId, result.error);

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Huỷ dòng order",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: `${result.orderNo} — ${detail}`,
  });
  redirect(withFlash(`/purchase-orders/${orderId}`, "purchase_line_cancelled"));
}

/** Huỷ phiếu (chỉ khi hàng chưa về). */
export async function cancelPurchaseOrderAction(formData: FormData) {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const orderId = readOrderId(formData);
  const reason = readReason(formData);
  if (!reason) backWithError(orderId, "Vui lòng nhập lý do huỷ phiếu (ít nhất 5 ký tự).");

  const result = await runTransition(orderId, async (tx, order) => {
    if (!canCancelPurchaseOrder(order.status)) {
      throw new PurchaseActionError("Hàng đã về kho — không huỷ phiếu được nữa.");
    }
    await tx.purchaseOrder.update({
      where: { id: order.id },
      data: {
        status: PurchaseOrderStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelledBy: currentUser.fullName,
        cancelReason: reason,
      },
    });
  });
  if (!result.ok) backWithError(orderId, result.error);

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Huỷ phiếu order",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: `${result.orderNo} — Lý do: ${reason}`,
  });
  redirect(withFlash(afterUrl(formData, orderId), "purchase_order_cancelled"));
}

/** Xoá hẳn phiếu Nháp (tạo nhầm). */
export async function deleteDraftPurchaseOrderAction(formData: FormData) {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const orderId = readOrderId(formData);

  const result = await runTransition(orderId, async (tx, order) => {
    if (order.status !== PurchaseOrderStatus.DRAFT) {
      throw new PurchaseActionError("Chỉ xoá được phiếu Nháp — phiếu đã đặt thì dùng Huỷ.");
    }
    await tx.purchaseOrder.delete({ where: { id: order.id } });
  });
  if (!result.ok) backWithError(orderId, result.error);

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Xoá phiếu order nháp",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: result.orderNo,
  });
  redirect(withFlash("/purchase-orders", "purchase_order_deleted"));
}
