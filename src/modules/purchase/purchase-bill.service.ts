import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { HANDOVER_PHOTO_FILENAME_RE } from "@/modules/asset/handover-photo.helpers";

// Ảnh bill/hoá đơn của phiếu order (chụp/tải lên lúc "Đã nhận hàng"). Cùng
// cách lưu với ảnh bàn giao: JPEG đã nén ở trình duyệt, kiểm magic bytes ở
// server (dùng chung extractHandoverPhotos), tên file YYYY/MM/<uuid>.jpg.
// Thư mục nằm trong uploads/ (bind-mount ra ~/itams/uploads trên VPS + được
// scripts/backup-pull-to-mac.sh kéo về Mac). Viết TĨNH path.join(process.cwd()
// ...) — xem ghi chú ở handover-photo.service.ts (Turbopack/standalone).
export const PURCHASE_BILL_DIR = path.join(process.cwd(), "uploads", "purchase-bills");

export const PURCHASE_BILL_MAX_COUNT = 5;

export function resolvePurchaseBillPath(fileName: string): string {
  if (!HANDOVER_PHOTO_FILENAME_RE.test(fileName)) {
    throw new Error("Tên file ảnh không hợp lệ.");
  }
  return path.join(PURCHASE_BILL_DIR, fileName);
}

export async function removePurchaseBillFiles(fileNames: string[]) {
  for (const fileName of fileNames) {
    try {
      await fs.unlink(resolvePurchaseBillPath(fileName));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") console.error("PURCHASE_BILL_UNLINK_ERROR:", fileName, error);
    }
  }
}

/** Ghi ảnh xuống đĩa; lỗi giữa chừng thì xoá các file đã ghi rồi ném lỗi. */
export async function savePurchaseBillFiles(
  buffers: Buffer[]
): Promise<{ fileName: string; sizeBytes: number }[]> {
  const now = new Date();
  const subDir = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  await fs.mkdir(path.join(PURCHASE_BILL_DIR, subDir), { recursive: true, mode: 0o755 });

  const saved: { fileName: string; sizeBytes: number }[] = [];
  try {
    for (const buffer of buffers) {
      const fileName = `${subDir}/${randomUUID()}.jpg`;
      await fs.writeFile(path.join(PURCHASE_BILL_DIR, fileName), buffer, { flag: "wx", mode: 0o644 });
      saved.push({ fileName, sizeBytes: buffer.length });
    }
  } catch (error) {
    await removePurchaseBillFiles(saved.map((item) => item.fileName));
    throw error;
  }
  return saved;
}
