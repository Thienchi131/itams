import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { HANDOVER_PHOTO_FILENAME_RE } from "@/modules/asset/handover-photo.helpers";
import { ACCESSORY_FIELDS, NO, YES, type ChangeSnapshot } from "@/modules/asset/change-request.helpers";

// Ảnh bằng chứng của đề xuất sửa thông tin — cùng cách lưu với ảnh bàn giao /
// bill order (JPEG đã nén ở trình duyệt, tên file UUID theo tháng). Thư mục
// nằm trong ./uploads nên đã có trong volume Docker + bản kéo backup về Mac.
export const CHANGE_REQUEST_PHOTO_DIR = path.join(process.cwd(), "uploads", "change-requests");
export const CHANGE_REQUEST_PHOTO_MAX_COUNT = 5;

export function resolveChangeRequestPhotoPath(fileName: string): string {
  if (!HANDOVER_PHOTO_FILENAME_RE.test(fileName)) throw new Error("Tên file ảnh không hợp lệ.");
  return path.join(CHANGE_REQUEST_PHOTO_DIR, fileName);
}

export async function removeChangeRequestPhotoFiles(fileNames: string[]) {
  for (const fileName of fileNames) {
    try {
      await fs.unlink(resolveChangeRequestPhotoPath(fileName));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") console.error("CHANGE_REQUEST_PHOTO_UNLINK_ERROR:", fileName, error);
    }
  }
}

export async function saveChangeRequestPhotoFiles(buffers: Buffer[]) {
  const now = new Date();
  const subDir = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  await fs.mkdir(path.join(CHANGE_REQUEST_PHOTO_DIR, subDir), { recursive: true, mode: 0o755 });
  const saved: { fileName: string; sizeBytes: number }[] = [];
  try {
    for (const buffer of buffers) {
      const fileName = `${subDir}/${randomUUID()}.jpg`;
      await fs.writeFile(path.join(CHANGE_REQUEST_PHOTO_DIR, fileName), buffer, { flag: "wx", mode: 0o644 });
      saved.push({ fileName, sizeBytes: buffer.length });
    }
  } catch (error) {
    await removeChangeRequestPhotoFiles(saved.map((s) => s.fileName));
    throw error;
  }
  return saved;
}

/** Giá trị hiện tại của các trường được đề xuất sửa. */
export function toChangeSnapshot(asset: {
  assetTag: string;
  serialNumber: string;
  modelId: number;
  color: string | null;
  condition: string | null;
  actualCpu: string | null;
  actualRam: string | null;
  actualStorage: string | null;
  actualScreen: string | null;
  actualGpu: string | null;
  note: string | null;
  accessories: { name: string }[];
}): ChangeSnapshot {
  const has = (name: string) => (asset.accessories.some((a) => a.name === name) ? YES : NO);
  return {
    assetTag: asset.assetTag,
    serialNumber: asset.serialNumber,
    modelId: asset.modelId,
    color: asset.color,
    condition: asset.condition,
    actualCpu: asset.actualCpu,
    actualRam: asset.actualRam,
    actualStorage: asset.actualStorage,
    actualScreen: asset.actualScreen,
    actualGpu: asset.actualGpu,
    note: asset.note,
    hasAdapter: has(ACCESSORY_FIELDS.hasAdapter),
    hasCable: has(ACCESSORY_FIELDS.hasCable),
  };
}

/** Số đề xuất chờ duyệt — cho badge menu Admin. */
export async function countPendingChangeRequests(): Promise<number> {
  return prisma.assetChangeRequest.count({ where: { status: "PENDING" } });
}

/** Tên model theo id (để hiện "Model: A → B" thay vì số). */
export async function modelLabelMap(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const models = await prisma.assetModel.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, brand: true, modelName: true },
  });
  return new Map(models.map((m) => [m.id, `${m.brand} ${m.modelName}`]));
}
