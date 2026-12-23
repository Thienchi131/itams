"use server";

import { redirect } from "next/navigation";
import {
  Prisma,
  PurchaseItemType,
  PurchaseOrderStatus,
  StockInType,
  SupplyTransactionType,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withFlash } from "@/lib/flash";
import { SERIAL_MAX_LENGTH } from "@/lib/format";
import { assertWarehouseScope } from "@/modules/auth/auth.service";
import { createAuditLog } from "@/modules/audit/audit-log.service";
import { createStockInRecords, findDuplicateSerials } from "@/modules/asset/stock-in.service";
import { remainingQty, statusAfterProgress } from "@/modules/purchase/purchase-order.helpers";
import { requirePurchaseAccess } from "@/modules/purchase/purchase-order.service";

// Thao tác phía IT KHO với hàng order đã về (Admin + IT, theo công tắc).
// Chỉ xử lý được khi phiếu đang RECEIVED và dòng thuộc kho trong phạm vi.
// Mỗi thao tác khoá dòng PurchaseOrder (FOR UPDATE) rồi kiểm lại số còn lại
// — 2 IT nhập cùng lúc không vượt số lượng đặt.

export type InboxFormState = { error: string } | null;

class InboxError extends Error {}

function addMonths(date: Date, months: number) {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

async function loadLineForIt(lineId: number, regionWarehouseIds: number[] | null) {
  const line = await prisma.purchaseOrderLine.findUnique({
    where: { id: lineId },
    select: {
      id: true,
      itemType: true,
      modelId: true,
      itemLabel: true,
      unit: true,
      warehouseId: true,
      quantity: true,
      doneQty: true,
      warrantyMonths: true,
      purchaseOrder: { select: { id: true, orderNo: true, vendorName: true, status: true } },
    },
  });
  if (!line || line.warehouseId === null) throw new InboxError("Không tìm thấy dòng hàng, vui lòng tải lại trang.");
  assertWarehouseScope({ regionWarehouseIds }, line.warehouseId);
  return line;
}

/** Khoá phiếu, đọc lại dòng + toàn bộ dòng của phiếu để tính trạng thái. */
async function lockAndRecheck(tx: Prisma.TransactionClient, orderId: number, lineId: number) {
  await tx.$executeRaw`SELECT 1 FROM "PurchaseOrder" WHERE "id" = ${orderId} FOR UPDATE`;
  const order = await tx.purchaseOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      lines: { select: { id: true, quantity: true, doneQty: true, issueNote: true } },
    },
  });
  if (!order) throw new InboxError("Phiếu order không còn tồn tại.");
  // Sai lệch tính theo TỪNG DÒNG: phiếu NEEDS_FIX vẫn nhập được các dòng khác.
  if (order.status !== PurchaseOrderStatus.RECEIVED && order.status !== PurchaseOrderStatus.NEEDS_FIX) {
    throw new InboxError("Phiếu không còn ở trạng thái chờ kho nhập.");
  }
  const line = order.lines.find((item) => item.id === lineId);
  if (!line) throw new InboxError("Dòng hàng không còn tồn tại.");
  if (line.issueNote) throw new InboxError("Dòng này đang chờ thu mua sửa sai lệch — chưa nhập được.");
  return { order, line };
}

async function finishProgress(
  tx: Prisma.TransactionClient,
  order: {
    id: number;
    status: PurchaseOrderStatus;
    lines: { id: number; quantity: number; doneQty: number; issueNote: string | null }[];
  },
  lineId: number,
  added: number
) {
  const lines = order.lines.map((item) =>
    item.id === lineId ? { ...item, doneQty: item.doneQty + added } : item
  );
  const next = statusAfterProgress(order.status, lines);
  if (next !== order.status) {
    await tx.purchaseOrder.update({
      where: { id: order.id },
      data: { status: next, completedAt: next === PurchaseOrderStatus.COMPLETED ? new Date() : null },
    });
  }
}

/** Thiết bị: IT nhập S/N (có thể nhập dần nhiều lần tới đủ số lượng). */
export async function enterPurchaseSerialsAction(
  _prev: InboxFormState,
  formData: FormData
): Promise<InboxFormState> {
  const currentUser = await requirePurchaseAccess("purchaseInbox");
  const lineId = Number(formData.get("lineId"));
  if (!Number.isInteger(lineId) || lineId <= 0) return { error: "Dòng hàng không hợp lệ." };

  let serials: string[];
  try {
    const raw: unknown = JSON.parse(String(formData.get("serialsJson") || "[]"));
    serials = (Array.isArray(raw) ? raw : []).map((s) => String(s ?? "").trim().toUpperCase()).filter(Boolean);
  } catch {
    return { error: "Dữ liệu form không hợp lệ, vui lòng thử lại." };
  }
  if (serials.length === 0) return { error: "Vui lòng nhập ít nhất 1 Serial Number." };
  const tooLong = serials.filter((s) => s.length > SERIAL_MAX_LENGTH);
  if (tooLong.length > 0) {
    return { error: `Serial dài quá ${SERIAL_MAX_LENGTH} ký tự: ${tooLong.join(", ")}` };
  }

  const hasAdapter = formData.get("hasAdapter") === "on";
  const hasCable = formData.get("hasCable") === "on";
  let stillRemaining = 0;

  try {
    const line = await loadLineForIt(lineId, currentUser.regionWarehouseIds);
    if (line.itemType !== PurchaseItemType.ASSET) throw new InboxError("Dòng này là vật tư, không nhập S/N.");
    if (line.modelId === null) {
      throw new InboxError("Model của dòng này đã bị xoá/gộp — dùng Báo sai lệch để thu mua chọn lại model.");
    }
    if (serials.length > remainingQty(line)) {
      throw new InboxError(`Dòng này chỉ còn ${remainingQty(line)} thiết bị chưa nhập.`);
    }

    const { duplicatedInInput, existingInSystem } = await findDuplicateSerials(serials);
    if (duplicatedInInput.length > 0 || existingInSystem.length > 0) {
      const parts: string[] = [];
      if (duplicatedInInput.length > 0) parts.push(`Bị lặp trong danh sách: ${duplicatedInInput.join(", ")}`);
      if (existingInSystem.length > 0) parts.push(`Đã tồn tại trong hệ thống: ${existingInSystem.join(", ")}`);
      throw new InboxError(`Phát hiện Serial Number trùng — ${parts.join(" | ")}`);
    }

    const model = await prisma.assetModel.findUnique({ where: { id: line.modelId } });
    if (!model) throw new InboxError("Model của dòng này không còn tồn tại — dùng Báo sai lệch.");

    const warehouseId = line.warehouseId!;
    const stockInDate = new Date();
    // Bảo hành lấy TỪ PHIẾU ORDER (thu mua nhập) — IT không chỉnh, không đọc
    // giá trị nào từ form gửi lên.
    const warrantyMonths = line.warrantyMonths ?? 0;

    await prisma.$transaction(async (tx) => {
      const { order, line: fresh } = await lockAndRecheck(tx, line.purchaseOrder.id, line.id);
      if (serials.length > remainingQty(fresh)) {
        throw new InboxError(`Dòng này chỉ còn ${remainingQty(fresh)} thiết bị chưa nhập (vừa có người nhập thêm).`);
      }

      await createStockInRecords(tx, {
        stockInDate,
        stockInType: StockInType.NEW_PURCHASE,
        vendorName: line.purchaseOrder.vendorName ?? "",
        warehouseId,
        slipNote: `Order ${line.purchaseOrder.orderNo} — ${serials.length} thiết bị ${line.itemLabel}`,
        createdBy: currentUser.fullName,
        warrantyEndDate: warrantyMonths > 0 ? addMonths(stockInDate, warrantyMonths) : null,
        conditionNote: "",
        returnedFrom: null,
        purchaseOrderLineId: line.id,
        lines: [
          {
            model,
            serialNumbers: serials,
            hasAdapter,
            hasCable,
            condition: "GOOD",
            damagedNote: "",
          },
        ],
      });

      await tx.purchaseOrderLine.update({
        where: { id: line.id },
        data: { doneQty: { increment: serials.length } },
      });
      await finishProgress(tx, order, line.id, serials.length);
      stillRemaining = remainingQty(fresh) - serials.length;
    });
  } catch (error) {
    if (error instanceof InboxError) return { error: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "Có Serial vừa được nhập bởi người khác — vui lòng kiểm tra lại danh sách." };
    }
    if (error instanceof Error && error.message.includes("phân quyền")) return { error: error.message };
    throw error;
  }

  // Còn thiếu -> ở lại đúng dòng này để nhập tiếp; đủ rồi mới về danh sách.
  redirect(
    withFlash(stillRemaining > 0 ? `/purchase-orders/inbox/${lineId}` : "/purchase-orders/inbox", "purchase_serials_entered")
  )
}

/**
 * Vật tư: IT xác nhận số lượng thực nhận -> cộng tồn vào vật tư ở đúng kho
 * nhận (chọn vật tư có sẵn, hoặc tạo mới nếu kho chưa có loại này).
 */
export async function confirmPurchaseSupplyAction(
  _prev: InboxFormState,
  formData: FormData
): Promise<InboxFormState> {
  const currentUser = await requirePurchaseAccess("purchaseInbox");
  const lineId = Number(formData.get("lineId"));
  const quantity = Number(formData.get("quantity"));
  const target = String(formData.get("supplyTarget") || "");
  const newCode = String(formData.get("newCode") || "").trim().toUpperCase().slice(0, 50);
  const minQuantity = Math.max(0, Math.floor(Number(formData.get("minQuantity") || 0)) || 0);

  if (!Number.isInteger(lineId) || lineId <= 0) return { error: "Dòng hàng không hợp lệ." };
  if (!Number.isInteger(quantity) || quantity <= 0) return { error: "Số lượng nhập phải là số nguyên lớn hơn 0." };

  try {
    const line = await loadLineForIt(lineId, currentUser.regionWarehouseIds);
    if (line.itemType !== PurchaseItemType.SUPPLY) throw new InboxError("Dòng này là thiết bị — nhập bằng S/N.");
    if (quantity > remainingQty(line)) {
      throw new InboxError(`Dòng này chỉ còn ${remainingQty(line)} ${line.unit ?? ""} chưa nhập.`);
    }
    const warehouseId = line.warehouseId!;

    let supplyId: number | null = null;
    if (target === "new") {
      if (!newCode) throw new InboxError("Vui lòng nhập Mã vật tư cho vật tư mới.");
      const existed = await prisma.supply.findUnique({ where: { code: newCode }, select: { id: true } });
      if (existed) throw new InboxError("Mã vật tư này đã tồn tại — chọn vật tư có sẵn hoặc đổi mã khác.");
    } else {
      supplyId = Number(target);
      const supply = Number.isInteger(supplyId) && supplyId > 0
        ? await prisma.supply.findUnique({ where: { id: supplyId }, select: { warehouseId: true } })
        : null;
      if (!supply || supply.warehouseId !== warehouseId) {
        throw new InboxError("Vui lòng chọn vật tư thuộc đúng kho nhận.");
      }
    }

    await prisma.$transaction(async (tx) => {
      const { order, line: fresh } = await lockAndRecheck(tx, line.purchaseOrder.id, line.id);
      if (quantity > remainingQty(fresh)) {
        throw new InboxError(`Dòng này chỉ còn ${remainingQty(fresh)} chưa nhập (vừa có người nhập thêm).`);
      }

      let finalSupplyId = supplyId;
      if (finalSupplyId === null) {
        const created = await tx.supply.create({
          data: {
            code: newCode,
            name: line.itemLabel,
            unit: line.unit || "cái",
            quantity: 0,
            minQuantity,
            warehouseId,
          },
          select: { id: true },
        });
        finalSupplyId = created.id;
      }

      await tx.supply.update({
        where: { id: finalSupplyId },
        data: { quantity: { increment: quantity } },
      });
      await tx.supplyTransaction.create({
        data: {
          supplyId: finalSupplyId,
          type: SupplyTransactionType.STOCK_IN,
          quantity,
          note: `Nhập từ phiếu order ${line.purchaseOrder.orderNo}${line.purchaseOrder.vendorName ? ` · NCC: ${line.purchaseOrder.vendorName}` : ""}`,
          createdBy: currentUser.fullName,
        },
      });
      await tx.purchaseOrderLine.update({
        where: { id: line.id },
        data: { doneQty: { increment: quantity }, supplyId: finalSupplyId },
      });
      await finishProgress(tx, order, line.id, quantity);
    });
  } catch (error) {
    if (error instanceof InboxError) return { error: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "Mã vật tư này vừa được dùng — vui lòng đổi mã khác." };
    }
    if (error instanceof Error && error.message.includes("phân quyền")) return { error: error.message };
    throw error;
  }

  redirect(withFlash("/purchase-orders/inbox", "purchase_supply_confirmed"));
}

/** IT báo sai lệch (thiếu hàng, sai model...) -> phiếu về Cần sửa cho thu mua. */
export async function reportPurchaseIssueAction(
  _prev: InboxFormState,
  formData: FormData
): Promise<InboxFormState> {
  const currentUser = await requirePurchaseAccess("purchaseInbox");
  const lineId = Number(formData.get("lineId"));
  const note = String(formData.get("issueNote") || "").trim().slice(0, 1000);

  if (!Number.isInteger(lineId) || lineId <= 0) return { error: "Dòng hàng không hợp lệ." };
  if (note.length < 5) return { error: "Vui lòng ghi rõ sai lệch (VD: thiếu 2 máy, sai model...)." };

  let orderNo = "";
  let orderId = 0;
  try {
    const line = await loadLineForIt(lineId, currentUser.regionWarehouseIds);
    orderNo = line.purchaseOrder.orderNo;
    orderId = line.purchaseOrder.id;

    await prisma.$transaction(async (tx) => {
      const { line: fresh } = await lockAndRecheck(tx, line.purchaseOrder.id, line.id);
      if (remainingQty(fresh) === 0) throw new InboxError("Dòng này đã nhập đủ — không báo sai lệch được.");
      // Chỉ đánh dấu ĐÚNG dòng này; các dòng khác của phiếu vẫn nhập bình thường.
      await tx.purchaseOrderLine.update({
        where: { id: line.id },
        data: { issueNote: note, issueReportedBy: currentUser.fullName, issueReportedAt: new Date() },
      });
      await tx.purchaseOrder.update({
        where: { id: line.purchaseOrder.id },
        data: { status: PurchaseOrderStatus.NEEDS_FIX },
      });
    });
  } catch (error) {
    if (error instanceof InboxError) return { error: error.message };
    if (error instanceof Error && error.message.includes("phân quyền")) return { error: error.message };
    throw error;
  }

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Kho báo sai lệch phiếu order",
    targetType: "PurchaseOrder",
    targetId: orderId,
    detail: `${orderNo}: ${note}`,
  });

  redirect(withFlash("/purchase-orders/inbox", "purchase_issue_reported"));
}
