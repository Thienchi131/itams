// Hàm THUẦN (không đụng DB) cho Order hàng thu mua — có test ở
// purchase-order.helpers.test.ts. Xem thiết kế ở prisma/schema.prisma
// (PurchaseOrder / PurchaseOrderLine).

export type PurchaseOrderStatusValue =
  | "DRAFT"
  | "ORDERED"
  | "RECEIVED"
  | "NEEDS_FIX"
  | "COMPLETED"
  | "CANCELLED";

export type PurchaseItemTypeValue = "ASSET" | "SUPPLY";

export const PURCHASE_STATUS_LABEL: Record<PurchaseOrderStatusValue, string> = {
  DRAFT: "Nháp",
  ORDERED: "Đã đặt hàng",
  RECEIVED: "Đã nhận hàng — chờ kho nhập",
  NEEDS_FIX: "Có dòng cần sửa (kho báo sai lệch)",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã huỷ",
};

export const PURCHASE_STATUS_STYLE: Record<PurchaseOrderStatusValue, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  ORDERED: "bg-blue-100 text-blue-700",
  RECEIVED: "bg-violet-100 text-violet-700",
  NEEDS_FIX: "bg-rose-100 text-rose-700",
  COMPLETED: "bg-emerald-100 text-emerald-700",
  CANCELLED: "bg-slate-200 text-slate-500",
};

export const PURCHASE_ITEM_TYPE_LABEL: Record<PurchaseItemTypeValue, string> = {
  ASSET: "Thiết bị",
  SUPPLY: "Vật tư",
};

export const PURCHASE_ORDER_MAX_LINES = 100;
// IT kho phải nhập xong S/N / xác nhận trong N ngày kể từ khi hàng về.
export const PURCHASE_ENTRY_DUE_DAYS = 2;

export function computeEntryDueAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + PURCHASE_ENTRY_DUE_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Dòng hàng quá hạn nhập: phiếu đang ở giai đoạn kho xử lý, dòng còn thiếu,
 * KHÔNG bị kho báo sai lệch (dòng đã báo là chờ thu mua, không tính), và đã
 * qua entryDueAt.
 */
export function isEntryOverdue(
  line: {
    quantity: number;
    doneQty: number;
    issueNote: string | null;
    entryDueAt: Date | null;
    orderStatus: PurchaseOrderStatusValue;
  },
  now: Date = new Date()
): boolean {
  return (
    (line.orderStatus === "RECEIVED" || line.orderStatus === "NEEDS_FIX") &&
    line.quantity - line.doneQty > 0 &&
    !line.issueNote &&
    line.entryDueAt !== null &&
    line.entryDueAt.getTime() <= now.getTime()
  );
}
export const PURCHASE_LINE_MAX_QTY = 10000;
export const PURCHASE_WARRANTY_OPTIONS = [6, 12, 18, 24, 36, 60] as const;

/** Thu mua được sửa nội dung phiếu ở các trạng thái này. */
export function canEditPurchaseOrder(status: PurchaseOrderStatusValue): boolean {
  return status === "DRAFT" || status === "ORDERED" || status === "NEEDS_FIX";
}

/** Huỷ chỉ khi hàng CHƯA về (chưa có gì vào kho). */
export function canCancelPurchaseOrder(status: PurchaseOrderStatusValue): boolean {
  return status === "DRAFT" || status === "ORDERED";
}

export function remainingQty(line: { quantity: number; doneQty: number }): number {
  return Math.max(0, line.quantity - line.doneQty);
}

/**
 * Trạng thái phiếu đang ở giai đoạn kho xử lý (RECEIVED / NEEDS_FIX), tính
 * lại theo từng dòng: còn dòng bị kho báo sai lệch -> NEEDS_FIX; mọi dòng đủ
 * số lượng -> COMPLETED; còn lại -> RECEIVED. Sai lệch tính THEO TỪNG DÒNG —
 * dòng khác của phiếu vẫn nhập bình thường (không khoá nguyên phiếu).
 * Trạng thái khác (Nháp, Đã đặt, Huỷ, Hoàn tất) giữ nguyên.
 */
export function statusAfterProgress(
  current: PurchaseOrderStatusValue,
  lines: { quantity: number; doneQty: number; issueNote?: string | null }[]
): PurchaseOrderStatusValue {
  if (current !== "RECEIVED" && current !== "NEEDS_FIX") return current;
  if (lines.some((line) => line.issueNote)) return "NEEDS_FIX";
  return lines.length > 0 && lines.every((line) => remainingQty(line) === 0)
    ? "COMPLETED"
    : "RECEIVED";
}

export type PurchaseLineInput = {
  // id của dòng đang có (sửa phiếu) — null = dòng mới.
  id: number | null;
  itemType: PurchaseItemTypeValue;
  modelId: number | null;
  supplyName: string;
  unit: string;
  warehouseId: number;
  quantity: number;
  // Chuỗi số đã chuẩn hoá ("1234.5") hoặc null.
  unitPrice: string | null;
  warrantyMonths: number | null;
  note: string;
};

/** Chuẩn hoá đơn giá người dùng gõ ("1,250.50", "1250", "") -> "1250.50" | null. */
export function parseUnitPrice(raw: unknown): { ok: true; value: string | null } | { ok: false } {
  const text = String(raw ?? "").trim().replace(/[\s,]/g, "");
  if (!text) return { ok: true, value: null };
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) return { ok: false };
  return { ok: true, value: text };
}

/**
 * Đọc + kiểm tra danh sách dòng order gửi lên từ form (JSON). Không tin dữ
 * liệu client: kiểm kiểu, số lượng, giá, bảo hành. Kiểm tồn tại model/kho/
 * phạm vi kho làm ở server action (cần DB).
 */
export function parsePurchaseLines(
  json: string
): { ok: true; lines: PurchaseLineInput[] } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(json || "[]");
  } catch {
    return { ok: false, error: "Dữ liệu phiếu không hợp lệ, vui lòng thử lại." };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Dữ liệu phiếu không hợp lệ, vui lòng thử lại." };
  }
  if (raw.length === 0) {
    return { ok: false, error: "Phiếu order cần ít nhất 1 dòng hàng." };
  }
  if (raw.length > PURCHASE_ORDER_MAX_LINES) {
    return { ok: false, error: `Tối đa ${PURCHASE_ORDER_MAX_LINES} dòng mỗi phiếu.` };
  }

  const lines: PurchaseLineInput[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = (raw[i] ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const itemType: PurchaseItemTypeValue = item.itemType === "SUPPLY" ? "SUPPLY" : "ASSET";
    const idNum = Number(item.id);
    const id = Number.isInteger(idNum) && idNum > 0 ? idNum : null;
    const modelIdNum = Number(item.modelId);
    const modelId = Number.isInteger(modelIdNum) && modelIdNum > 0 ? modelIdNum : null;
    const supplyName = String(item.supplyName ?? "").trim().slice(0, 200);
    const unit = String(item.unit ?? "").trim().slice(0, 30);
    const warehouseId = Number(item.warehouseId);
    const quantity = Number(item.quantity);
    const note = String(item.note ?? "").trim().slice(0, 500);

    if (itemType === "ASSET" && !modelId) {
      return { ok: false, error: `Dòng ${n}: chưa chọn Model thiết bị.` };
    }
    if (itemType === "SUPPLY" && !supplyName) {
      return { ok: false, error: `Dòng ${n}: chưa nhập tên vật tư.` };
    }
    if (itemType === "SUPPLY" && !unit) {
      return { ok: false, error: `Dòng ${n}: chưa nhập đơn vị tính của vật tư.` };
    }
    if (!Number.isInteger(warehouseId) || warehouseId <= 0) {
      return { ok: false, error: `Dòng ${n}: chưa chọn kho nhận.` };
    }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > PURCHASE_LINE_MAX_QTY) {
      return {
        ok: false,
        error: `Dòng ${n}: số lượng phải là số nguyên từ 1 đến ${PURCHASE_LINE_MAX_QTY}.`,
      };
    }

    const price = parseUnitPrice(item.unitPrice);
    if (!price.ok) {
      return { ok: false, error: `Dòng ${n}: đơn giá không hợp lệ (chỉ số, tối đa 2 số lẻ).` };
    }

    let warrantyMonths: number | null = null;
    if (itemType === "ASSET") {
      const w = Number(item.warrantyMonths);
      if (item.warrantyMonths !== null && item.warrantyMonths !== "" && item.warrantyMonths !== undefined) {
        if (!Number.isInteger(w) || w < 0 || w > 120) {
          return { ok: false, error: `Dòng ${n}: số tháng bảo hành không hợp lệ.` };
        }
        warrantyMonths = w;
      }
    }

    lines.push({
      id,
      itemType,
      modelId: itemType === "ASSET" ? modelId : null,
      supplyName: itemType === "SUPPLY" ? supplyName : "",
      unit: itemType === "SUPPLY" ? unit : "",
      warehouseId,
      quantity,
      unitPrice: price.value,
      warrantyMonths,
      note,
    });
  }

  return { ok: true, lines };
}

/** Định dạng tiền: 1234567.5 -> "1,234,567.50" (giữ 2 số lẻ khi có). */
export function formatMoney(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** Chuẩn hoá tên vật tư để so khớp (không phân biệt hoa/thường, khoảng trắng). */
export function normalizeSupplyName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

// Tiền tệ trên phiếu order — danh sách cố định theo các nước công ty đang có kho.
export const PURCHASE_CURRENCIES = [
  { code: "USD", label: "USD — Đô la Mỹ" },
  { code: "AED", label: "AED — Dirham UAE (Dubai)" },
  { code: "PHP", label: "PHP — Peso Philippines" },
  { code: "THB", label: "THB — Baht Thái Lan" },
  { code: "KHR", label: "KHR — Riel Campuchia" },
  { code: "AMD", label: "AMD — Dram Armenia" },
  { code: "GEL", label: "GEL — Lari Georgia" },
  { code: "BDT", label: "BDT — Taka Bangladesh" },
] as const;

/**
 * Chuẩn hoá tiền tệ gửi lên. Nhận mã trong danh sách; mã cũ ngoài danh sách
 * (phiếu tạo trước khi có dropdown) chỉ được giữ nguyên khi trùng giá trị cũ.
 */
export function normalizePurchaseCurrency(raw: string, previous: string | null = null): string | null {
  const code = raw.trim().toUpperCase();
  if (!code) return null;
  if (PURCHASE_CURRENCIES.some((c) => c.code === code)) return code;
  if (previous && code === previous.toUpperCase()) return previous;
  return "invalid";
}

