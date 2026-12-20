"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN, ROLE_PURCHASING } from "@/modules/auth/permissions";
import { createAuditLog } from "@/modules/audit/audit-log.service";
import { redirect } from "next/navigation";
import { withFlash } from "@/lib/flash";

function getSmartValue(formData: FormData, name: string) {
  const selected = String(formData.get(`${name}Select`) || "").trim();

  if (selected === "__OTHER__") {
    return String(formData.get(`${name}Other`) || "").trim();
  }

  return selected;
}

async function saveMasterOption(type: string, value?: string | null) {
  if (!value) return;

  await prisma.masterOption.upsert({
    where: {
      type_value: {
        type,
        value,
      },
    },
    update: {},
    create: {
      type,
      value,
    },
  });
}

// AssetCategory.name @unique so khớp PHÂN BIỆT hoa/thường ở tầng DB — dùng
// thẳng prisma.assetCategory.upsert({ where: { name } }) trước đây khiến gõ
// lệch case (VD "MacBook" vs "Macbook") tự tạo ra 2 category trùng nghĩa
// khác nhau (xem prisma/merge-duplicate-categories.ts, đã dùng để gộp lại 1
// lần). Tìm trước theo kiểu KHÔNG phân biệt hoa/thường, chỉ tạo mới nếu thật
// sự chưa có, để không tái diễn.
async function findOrCreateCategory(name: string) {
  const existing = await prisma.assetCategory.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (existing) return existing;

  return prisma.assetCategory.create({ data: { name } });
}

type CreateModelResult =
  | { ok: true; model: { id: number; brand: string; modelName: string; modelCode: string | null; categoryName: string } }
  | { ok: false; error: "duplicate_model" | "duplicate_code" };

// Logic tạo model DÙNG CHUNG cho trang Thêm Model (createModelAction) và
// popup Thêm model nhanh ở phiếu Order (quickCreateModelAction) — cùng đọc
// đúng các field của ModelCodeCategoryFields/SmartSelect, cùng kiểm trùng.
async function createModelFromForm(
  formData: FormData,
  currentUser: { fullName: string; role: { name: string } }
): Promise<CreateModelResult> {
  // Model Code luôn chuẩn hoá thành CHỮ HOA trước khi lưu (giống Warehouse
  // Code) — vừa nhất quán hiển thị, vừa tránh 2 mã chỉ khác hoa/thường bị
  // coi là khác nhau (VD "ip16pl128" vs "IP16PL128").
  const modelCode = String(formData.get("modelCode") || "").trim().toUpperCase();
  const categoryName = getSmartValue(formData, "category");
  const brand = getSmartValue(formData, "brand");
  const modelName = String(formData.get("modelName") || "").trim();

  const cpu = getSmartValue(formData, "defaultCpu");
  const ram = getSmartValue(formData, "defaultRam");
  const storage = getSmartValue(formData, "defaultStorage");
  const screen = getSmartValue(formData, "defaultScreen");
  const gpu = getSmartValue(formData, "defaultGpu");
  const note = String(formData.get("note") || "").trim();

  const category = await findOrCreateCategory(categoryName);

  await saveMasterOption("CATEGORY", categoryName);
  await saveMasterOption("BRAND", brand);
  await saveMasterOption("CPU", cpu);
  await saveMasterOption("RAM", ram);
  await saveMasterOption("STORAGE", storage);
  await saveMasterOption("SCREEN", screen);
  await saveMasterOption("GPU", gpu);

  // AssetModel có ràng buộc unique (brand, modelName) — check trước và
  // trả mã lỗi thay vì để lỗi P2002 rơi thẳng xuống, làm crash trang.
  // Check trùng brand+modelName KHÔNG phân biệt hoa/thường — trước đây so
  // khớp chính xác từng ký tự (equals mặc định của Prisma), nên "MacBook
  // Pro" và "macbook pro" bị coi là 2 model khác nhau, lọt qua check này rồi
  // vẫn tạo được model trùng nghĩa (giống lỗi đã gặp và sửa ở AssetCategory).
  const existed = await prisma.assetModel.findFirst({
    where: {
      brand: { equals: brand, mode: "insensitive" },
      modelName: { equals: modelName, mode: "insensitive" },
    },
  });

  if (existed) {
    return { ok: false, error: "duplicate_model" };
  }

  // modelCode CŨNG unique riêng ở DB (khác ràng buộc (brand, modelName) ở
  // trên) — 2 model khác brand/tên hoàn toàn vẫn có thể lỡ gõ trùng Model
  // Code. Vẫn dùng mode "insensitive" (dù giờ luôn lưu hoa) để bắt được cả
  // các mã CŨ trong DB từ trước khi có chuẩn hoá này.
  if (modelCode) {
    const existedCode = await prisma.assetModel.findFirst({
      where: { modelCode: { equals: modelCode, mode: "insensitive" } },
    });

    if (existedCode) {
      return { ok: false, error: "duplicate_code" };
    }
  }

  const createdModel = await prisma.assetModel.create({
    data: {
      modelCode: modelCode || null,
      categoryId: category.id,
      brand,
      modelName,
      defaultCpu: cpu || null,
      defaultRam: ram || null,
      defaultStorage: storage || null,
      defaultScreen: screen || null,
      defaultGpu: gpu || null,
      note: note || null,
    },
  });

  // Model do thu mua tạo — ghi Audit log để Admin rà lại (tránh tạo trùng).
  if (currentUser.role.name === ROLE_PURCHASING) {
    await createAuditLog({
      actorName: currentUser.fullName,
      action: "Thu mua tạo model",
      targetType: "AssetModel",
      targetId: createdModel.id,
      detail: `${brand} ${modelName}${modelCode ? ` (${modelCode})` : ""} — loại ${categoryName}`,
    });
  }

  return {
    ok: true,
    model: {
      id: createdModel.id,
      brand: createdModel.brand,
      modelName: createdModel.modelName,
      modelCode: createdModel.modelCode,
      categoryName: category.name,
    },
  };
}

export async function createModelAction(formData: FormData) {
  // Admin + Purchasing (thu mua thêm model cho hàng mới đặt). Sửa/xoá/gộp
  // model vẫn chỉ Admin (models/actions.ts, models/[id]/actions.ts).
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_PURCHASING]);

  const result = await createModelFromForm(formData, currentUser);
  if (!result.ok) {
    redirect(`/models/new?error=${result.error}`);
  }

  redirect(withFlash("/models", "model_created"));
}

export type QuickCreateModelResult =
  | {
      ok: true;
      model: { id: number; label: string; modelCode: string | null; category: string };
    }
  | { ok: false; error: string };

const QUICK_MODEL_ERRORS: Record<string, string> = {
  duplicate_model: "Model này (cùng Brand + Model Name) đã có trong danh mục — tìm và chọn model đó.",
  duplicate_code: "Model Code này đã được dùng bởi 1 model khác.",
};

/**
 * Popup "Thêm model" ngay trong phiếu Order — tạo xong trả về model để form
 * chọn luôn, KHÔNG rời trang (phiếu đang nhập dở không bị mất).
 * Gọi trực tiếp từ client: lỗi nghiệp vụ trả về { ok:false } (không throw).
 */
export async function quickCreateModelAction(formData: FormData): Promise<QuickCreateModelResult> {
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_PURCHASING]);

  if (
    !getSmartValue(formData, "category") ||
    !getSmartValue(formData, "brand") ||
    !String(formData.get("modelName") || "").trim()
  ) {
    return { ok: false, error: "Vui lòng nhập đủ Loại thiết bị, Brand và Model Name." };
  }

  const result = await createModelFromForm(formData, currentUser);
  if (!result.ok) {
    return { ok: false, error: QUICK_MODEL_ERRORS[result.error] ?? "Không tạo được model." };
  }

  return {
    ok: true,
    model: {
      id: result.model.id,
      label: `${result.model.brand} ${result.model.modelName}`.trim(),
      modelCode: result.model.modelCode,
      category: result.model.categoryName,
    },
  };
}
