// Hàm THUẦN cho "Đề xuất sửa thông tin thiết bị" (IT gửi, Admin duyệt) — có
// test ở change-request.helpers.test.ts. Không đụng DB để dùng được cả client.

/** Các trường IT được đề xuất sửa (khớp form Chỉnh sửa thiết bị của Admin). */
export const CHANGE_FIELDS = [
  "assetTag",
  "serialNumber",
  "modelId",
  "color",
  "condition",
  "actualCpu",
  "actualRam",
  "actualStorage",
  "actualScreen",
  "actualGpu",
  "note",
  "hasAdapter",
  "hasCable",
] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];

export const CHANGE_FIELD_LABEL: Record<ChangeField, string> = {
  assetTag: "Asset Tag",
  serialNumber: "Serial Number",
  modelId: "Model",
  color: "Màu sắc",
  condition: "Tình trạng",
  actualCpu: "CPU",
  actualRam: "RAM",
  actualStorage: "Ổ cứng",
  actualScreen: "Màn hình",
  actualGpu: "GPU",
  note: "Ghi chú",
  hasAdapter: "Kèm Adapter",
  hasCable: "Kèm Cáp sạc",
};

/** 2 phụ kiện dạng tick (lưu ở AssetAccessory, tên cố định như form Nhập kho). */
export const ACCESSORY_FIELDS = { hasAdapter: "Adapter", hasCable: "Cáp sạc" } as const;
export type AccessoryField = keyof typeof ACCESSORY_FIELDS;
export const YES = "Có";
export const NO = "Không";

export function isAccessoryField(field: string): field is AccessoryField {
  return field in ACCESSORY_FIELDS;
}

/** Checkbox gửi lên ("on"/"true"/"Có") -> "Có" | "Không". */
export function toYesNo(raw: unknown): string {
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "on" || v === "true" || v === "1" || v === "có" ? YES : NO;
}

/** Giá trị đang lưu của 1 thiết bị (modelId dạng số, còn lại chuỗi/null). */
export type ChangeSnapshot = { [K in ChangeField]: K extends "modelId" ? number : string | null };

/** 1 thay đổi: from/to là giá trị lưu DB; modelId lưu số. */
export type ChangeEntry = { from: string | number | null; to: string | number | null };
export type ChangeSet = Partial<Record<ChangeField, ChangeEntry>>;

export const CHANGE_REASON_MIN = 5;
export const CHANGE_REASON_MAX = 1000;
const TEXT_MAX = 500;

function cleanText(raw: unknown): string | null {
  const value = String(raw ?? "").trim().slice(0, TEXT_MAX);
  return value === "" ? null : value;
}

/**
 * So form đề xuất với giá trị hiện tại -> chỉ giữ các trường thật sự khác.
 * S/N viết hoa như form Nhập kho / Chỉnh sửa. Asset Tag, S/N, Model bắt buộc.
 */
export function buildChangeSet(
  current: ChangeSnapshot,
  input: Record<string, unknown>
): { ok: true; changes: ChangeSet } | { ok: false; error: string } {
  const next: ChangeSnapshot = { ...current };
  for (const field of CHANGE_FIELDS) {
    if (!(field in input)) continue;
    if (field === "modelId") {
      const id = Number(input.modelId);
      if (!Number.isInteger(id) || id <= 0) return { ok: false, error: "Vui lòng chọn Model thiết bị." };
      next.modelId = id;
    } else if (isAccessoryField(field)) {
      next[field] = toYesNo(input[field]);
    } else if (field === "serialNumber") {
      next.serialNumber = cleanText(input.serialNumber)?.toUpperCase() ?? null;
    } else {
      next[field] = cleanText(input[field]);
    }
  }
  if (!next.assetTag || !next.serialNumber) return { ok: false, error: "Asset Tag và Serial Number không được để trống." };

  const changes: ChangeSet = {};
  for (const field of CHANGE_FIELDS) {
    if (next[field] !== current[field]) changes[field] = { from: current[field], to: next[field] };
  }
  if (Object.keys(changes).length === 0) return { ok: false, error: "Chưa có thông tin nào thay đổi so với hiện tại." };
  return { ok: true, changes };
}

/** Đọc lại JSON từ DB (bỏ trường lạ) — an toàn khi hiển thị/áp dụng. */
export function parseChangeSet(raw: unknown): ChangeSet {
  const out: ChangeSet = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const field of CHANGE_FIELDS) {
    const entry = (raw as Record<string, unknown>)[field];
    if (entry && typeof entry === "object" && "to" in entry) {
      const e = entry as { from?: unknown; to?: unknown };
      const norm = (v: unknown) => (v === null || v === undefined ? null : typeof v === "number" ? v : String(v));
      out[field] = { from: norm(e.from), to: norm(e.to) };
    }
  }
  return out;
}

/** Dòng tóm tắt cho lịch sử/audit: "Serial Number: ABC → ABD; RAM: 8GB → 16GB". */
export function describeChanges(changes: ChangeSet, modelLabel: (id: number) => string = (id) => `#${id}`): string {
  return CHANGE_FIELDS.filter((f) => changes[f])
    .map((f) => {
      const e = changes[f]!;
      const show = (v: string | number | null) =>
        v === null || v === "" ? "(trống)" : f === "modelId" && typeof v === "number" ? modelLabel(v) : String(v);
      return `${CHANGE_FIELD_LABEL[f]}: ${show(e.from)} → ${show(e.to)}`;
    })
    .join("; ");
}

/**
 * Giá trị hiện tại của thiết bị còn khớp "from" của đề xuất không — Admin sửa
 * tay hoặc 1 đề xuất khác đã đổi trường đó thì phải từ chối/gửi lại.
 */
export function staleFields(current: ChangeSnapshot, changes: ChangeSet): ChangeField[] {
  return CHANGE_FIELDS.filter((f) => changes[f] && changes[f]!.from !== current[f]);
}
