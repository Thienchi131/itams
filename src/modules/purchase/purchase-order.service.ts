import { redirect } from "next/navigation";
import { AssetStatus, PurchaseOrderStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireLogin } from "@/modules/auth/auth.service";
import { canAccessMenu, ROLE_ADMIN, type MenuKey } from "@/modules/auth/permissions";
import { isEntryOverdue, normalizeSupplyName, remainingQty } from "./purchase-order.helpers";

// Order hàng thu mua — truy vấn DB. Thiết kế: prisma/schema.prisma
// (PurchaseOrder). QUY TẮC GIÁ: mọi hàm phục vụ phía IT (inbox) select tường
// minh, KHÔNG BAO GIỜ lấy unitPrice.

type PurchaseMenu = Extract<MenuKey, "purchaseOrders" | "purchaseInbox">;

/** Công tắc Cài đặt > Order hàng. Mặc định TẮT (chưa có dòng = tắt). */
export async function isPurchaseOrderEnabled(): Promise<boolean> {
  const settings = await prisma.purchaseOrderSettings.findUnique({ where: { id: 1 } });
  return settings?.enabled ?? false;
}

/** Thấy menu/trang Order: đúng role VÀ (là Admin HOẶC tính năng đang bật). */
export function canUsePurchaseMenu(roleName: string, menu: PurchaseMenu, enabled: boolean) {
  return canAccessMenu(roleName, menu) && (roleName === ROLE_ADMIN || enabled);
}

/** Dùng đầu mọi page/action của Order — chặn role + công tắc. */
export async function requirePurchaseAccess(menu: PurchaseMenu) {
  const user = await requireLogin();
  const enabled = await isPurchaseOrderEnabled();
  if (!canUsePurchaseMenu(user.role.name, menu, enabled)) {
    redirect("/access-denied");
  }
  return user;
}

/** Kho được chọn làm kho nhận (theo phạm vi kho của người dùng). */
export async function getScopedWarehouses(regionWarehouseIds: number[] | null) {
  return prisma.warehouse.findMany({
    where: regionWarehouseIds ? { id: { in: regionWarehouseIds } } : undefined,
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });
}

export type CatalogModel = {
  id: number;
  label: string;
  modelCode: string | null;
  category: string;
  // warehouseId -> số máy Trong kho (IN_STOCK)
  stock: Record<number, number>;
};

export type CatalogSupply = {
  // Tên chuẩn hoá (khoá gộp) + tên hiển thị + đơn vị
  key: string;
  name: string;
  unit: string;
  // warehouseId -> số tồn
  stock: Record<number, number>;
};

/**
 * Danh mục cho form Order: model + vật tư kèm TỒN THEO KHO (chỉ các kho trong
 * phạm vi người dùng) để thu mua gõ tên là thấy kho nào còn bao nhiêu.
 */
export async function getPurchaseCatalog(regionWarehouseIds: number[] | null) {
  const warehouseFilter = regionWarehouseIds ? { in: regionWarehouseIds } : undefined;

  const [models, assetStock, supplies] = await Promise.all([
    prisma.assetModel.findMany({
      select: {
        id: true,
        brand: true,
        modelName: true,
        modelCode: true,
        category: { select: { name: true } },
      },
      orderBy: [{ brand: "asc" }, { modelName: "asc" }],
    }),
    prisma.asset.groupBy({
      by: ["modelId", "warehouseId"],
      where: {
        status: AssetStatus.IN_STOCK,
        warehouseId: warehouseFilter ?? { not: null },
      },
      _count: { _all: true },
    }),
    prisma.supply.findMany({
      where: { warehouseId: warehouseFilter ?? { not: null } },
      select: { name: true, unit: true, quantity: true, warehouseId: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const stockByModel = new Map<number, Record<number, number>>();
  for (const row of assetStock) {
    if (row.warehouseId === null) continue;
    const entry = stockByModel.get(row.modelId) ?? {};
    entry[row.warehouseId] = row._count._all;
    stockByModel.set(row.modelId, entry);
  }

  const catalogModels: CatalogModel[] = models.map((model) => ({
    id: model.id,
    label: `${model.brand} ${model.modelName}`.trim(),
    modelCode: model.modelCode,
    category: model.category.name,
    stock: stockByModel.get(model.id) ?? {},
  }));

  const supplyMap = new Map<string, CatalogSupply>();
  for (const supply of supplies) {
    if (supply.warehouseId === null) continue;
    const key = normalizeSupplyName(supply.name);
    const entry = supplyMap.get(key) ?? { key, name: supply.name.trim(), unit: supply.unit, stock: {} };
    entry.stock[supply.warehouseId] = (entry.stock[supply.warehouseId] ?? 0) + supply.quantity;
    supplyMap.set(key, entry);
  }

  return { models: catalogModels, supplies: [...supplyMap.values()] };
}

/** Số phiếu dạng PO-YYMMDD-NNN (NNN = thứ tự trong ngày). */
export async function generatePurchaseOrderNo(tx: Prisma.TransactionClient): Promise<string> {
  const now = new Date();
  const prefix = `PO-${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-`;
  const last = await tx.purchaseOrder.findFirst({
    where: { orderNo: { startsWith: prefix } },
    orderBy: { orderNo: "desc" },
    select: { orderNo: true },
  });
  const lastSeq = last ? Number(last.orderNo.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(3, "0")}`;
}

/** Danh sách phiếu cho thu mua/Admin (có tổng tiền). */
export async function getPurchaseOrders(status?: PurchaseOrderStatus) {
  return prisma.purchaseOrder.findMany({
    where: status ? { status } : undefined,
    include: {
      lines: {
        select: { quantity: true, doneQty: true, unitPrice: true, itemType: true, warehouseLabel: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
}

/** Chi tiết 1 phiếu cho thu mua/Admin (CÓ giá). */
export async function getPurchaseOrderDetail(id: number) {
  return prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      lines: {
        orderBy: { id: "asc" },
        include: {
          stockInSlips: { select: { id: true, slipNo: true, createdAt: true, createdBy: true } },
        },
      },
      bills: { orderBy: { id: "asc" }, select: { id: true, uploadedBy: true, createdAt: true } },
    },
  });
}

// --- Phía IT kho (KHÔNG có giá) -------------------------------------------

const INBOX_LINE_SELECT = {
  id: true,
  itemType: true,
  modelId: true,
  itemLabel: true,
  unit: true,
  warehouseId: true,
  warehouseLabel: true,
  quantity: true,
  doneQty: true,
  warrantyMonths: true,
  supplyId: true,
  note: true,
  issueNote: true,
  issueReportedBy: true,
  issueReportedAt: true,
  entryDueAt: true,
  purchaseOrder: {
    select: {
      id: true,
      orderNo: true,
      vendorName: true,
      status: true,
      receivedAt: true,
      receivedBy: true,
      note: true,
    },
  },
} satisfies Prisma.PurchaseOrderLineSelect;

export type InboxLine = Prisma.PurchaseOrderLineGetPayload<{ select: typeof INBOX_LINE_SELECT }>;

function inboxWhere(regionWarehouseIds: number[] | null): Prisma.PurchaseOrderLineWhereInput {
  return {
    purchaseOrder: { status: { in: [PurchaseOrderStatus.RECEIVED, PurchaseOrderStatus.NEEDS_FIX] } },
    warehouseId: regionWarehouseIds ? { in: regionWarehouseIds } : { not: null },
  };
}

/**
 * Dòng hàng đã về thuộc kho trong phạm vi (phiếu RECEIVED / NEEDS_FIX). Dòng
 * bị báo sai lệch (issueNote) hiện "Chờ thu mua sửa", các dòng khác của cùng
 * phiếu vẫn nhập bình thường. Dòng đã đủ thì bỏ.
 */
export async function getInboxLines(regionWarehouseIds: number[] | null): Promise<InboxLine[]> {
  const lines = await prisma.purchaseOrderLine.findMany({
    where: inboxWhere(regionWarehouseIds),
    select: INBOX_LINE_SELECT,
    orderBy: [{ purchaseOrder: { receivedAt: "asc" } }, { id: "asc" }],
  });
  return lines.filter((line) => remainingQty(line) > 0);
}

/** 1 dòng cho trang nhập S/N / xác nhận vật tư (KHÔNG có giá). */
export async function getInboxLine(lineId: number) {
  return prisma.purchaseOrderLine.findUnique({
    where: { id: lineId },
    select: {
      ...INBOX_LINE_SELECT,
      model: { select: { id: true, brand: true, modelName: true, modelCode: true } },
    },
  });
}

/** Số dòng đang chờ IT xử lý (không tính dòng đang chờ thu mua sửa) — cho banner + popup. */
export async function countPendingInboxLines(regionWarehouseIds: number[] | null): Promise<number> {
  const lines = await prisma.purchaseOrderLine.findMany({
    where: { ...inboxWhere(regionWarehouseIds), issueNote: null },
    select: { quantity: true, doneQty: true },
  });
  return lines.filter((line) => remainingQty(line) > 0).length;
}

/** Số phiếu kho báo sai lệch, chờ thu mua sửa — cho banner + popup thu mua. */
export async function countNeedsFixOrders(): Promise<number> {
  return prisma.purchaseOrder.count({ where: { status: PurchaseOrderStatus.NEEDS_FIX } });
}

/** Gợi ý cho popup Thêm model (giống trang Thêm Model: lấy từ MasterOption). */
export async function getModelOptions() {
  const options = await prisma.masterOption.findMany({
    where: { type: { in: ["CATEGORY", "BRAND", "CPU", "RAM", "STORAGE"] } },
    select: { type: true, value: true },
    orderBy: { value: "asc" },
  });
  const pick = (type: string) => options.filter((o) => o.type === type).map((o) => o.value);
  return {
    category: pick("CATEGORY"),
    brand: pick("BRAND"),
    cpu: pick("CPU"),
    ram: pick("RAM"),
    storage: pick("STORAGE"),
  };
}

/**
 * Truy vết thiết bị của 1 phiếu order: phiếu -> dòng -> phiếu nhập kho (IT
 * nhập S/N, StockInSlip.purchaseOrderLineId) -> từng thiết bị -> hiện đang ở
 * đâu (trong kho nào / đã cấp cho ai / bảo trì / thanh lý...). Không lưu thêm
 * gì — đọc thẳng trạng thái hiện tại của Asset.
 */
export async function getPurchaseOrderAssets(orderId: number) {
  const items = await prisma.stockInItem.findMany({
    where: { stockInSlip: { purchaseOrderLine: { purchaseOrderId: orderId } } },
    select: {
      stockInSlip: { select: { purchaseOrderLineId: true, createdAt: true } },
      asset: {
        select: {
          id: true,
          assetTag: true,
          serialNumber: true,
          status: true,
          liquidatedAt: true,
          model: { select: { brand: true, modelName: true } },
          warehouse: { select: { code: true, name: true } },
          currentEmployee: { select: { id: true, fullName: true, employeeCode: true } },
        },
      },
    },
    orderBy: { id: "asc" },
  });
  return items.map((item) => ({
    ...item.asset,
    lineId: item.stockInSlip.purchaseOrderLineId,
    stockedInAt: item.stockInSlip.createdAt,
  }));
}

/**
 * Số dòng hàng order QUÁ HẠN nhập (quá 2 ngày từ lúc hàng về / gửi lại) ở
 * các kho trong phạm vi — > 0 thì IT bị khoá các trang khác (AppLayout).
 */
export async function countOverdueInboxLines(
  regionWarehouseIds: number[] | null,
  now: Date = new Date()
): Promise<number> {
  const lines = await prisma.purchaseOrderLine.findMany({
    where: { ...inboxWhere(regionWarehouseIds), issueNote: null, entryDueAt: { lte: now } },
    select: {
      quantity: true,
      doneQty: true,
      issueNote: true,
      entryDueAt: true,
      purchaseOrder: { select: { status: true } },
    },
  });
  return lines.filter((line) => isEntryOverdue({ ...line, orderStatus: line.purchaseOrder.status }, now)).length;
}
