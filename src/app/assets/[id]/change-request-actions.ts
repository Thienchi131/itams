"use server";

import { HistoryAction, Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { withFlash } from "@/lib/flash";
import { assertWarehouseScope, requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN, ROLE_IT } from "@/modules/auth/permissions";
import { createAuditLog } from "@/modules/audit/audit-log.service";
import { extractHandoverPhotos } from "@/modules/asset/handover-photo.service";
import {
  buildChangeSet,
  CHANGE_FIELDS,
  CHANGE_REASON_MAX,
  CHANGE_REASON_MIN,
  describeChanges,
  parseChangeSet,
  staleFields,
  CHANGE_FIELD_LABEL,
  ACCESSORY_FIELDS,
  isAccessoryField,
  YES,
} from "@/modules/asset/change-request.helpers";
import {
  CHANGE_REQUEST_PHOTO_MAX_COUNT,
  modelLabelMap,
  removeChangeRequestPhotoFiles,
  saveChangeRequestPhotoFiles,
  toChangeSnapshot,
} from "@/modules/asset/change-request.service";

export type ChangeRequestState = { error: string } | null;

class ChangeRequestError extends Error {}

/** Trùng S/N / Asset Tag với thiết bị KHÁC thì không cho gửi/duyệt. */
async function assertNoDuplicate(assetId: number, assetTag: unknown, serialNumber: unknown) {
  const [tag, serial] = await Promise.all([
    typeof assetTag === "string"
      ? prisma.asset.findFirst({ where: { assetTag, id: { not: assetId } }, select: { id: true } })
      : null,
    typeof serialNumber === "string"
      ? prisma.asset.findFirst({ where: { serialNumber, id: { not: assetId } }, select: { id: true } })
      : null,
  ]);
  if (tag) throw new ChangeRequestError("Asset Tag mới đã được dùng bởi thiết bị khác.");
  if (serial) throw new ChangeRequestError("Serial Number mới đã được dùng bởi thiết bị khác.");
}

/**
 * IT gửi đề xuất sửa thông tin thiết bị. ẢNH BẮT BUỘC (ít nhất 1). Mỗi thiết
 * bị chỉ có 1 đề xuất đang chờ duyệt.
 */
export async function submitChangeRequestAction(
  _prev: ChangeRequestState,
  formData: FormData
): Promise<ChangeRequestState> {
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_IT]);
  const assetId = Number(formData.get("assetId"));
  if (!Number.isInteger(assetId) || assetId <= 0) return { error: "Thiết bị không hợp lệ." };

  const reason = String(formData.get("reason") || "").trim().slice(0, CHANGE_REASON_MAX);
  if (reason.length < CHANGE_REASON_MIN) {
    return { error: `Vui lòng ghi lý do (ít nhất ${CHANGE_REASON_MIN} ký tự) — VD: gõ nhầm 1 ký tự S/N lúc nhập kho.` };
  }

  const asset = await prisma.asset.findUnique({ where: { id: assetId }, include: { accessories: { select: { name: true } } } });
  if (!asset) return { error: "Không tìm thấy thiết bị." };
  assertWarehouseScope(currentUser, asset.warehouseId);

  const input: Record<string, unknown> = {};
  for (const field of CHANGE_FIELDS) input[field] = formData.get(field) ?? "";
  const built = buildChangeSet(toChangeSnapshot(asset), input);
  if (!built.ok) return { error: built.error };
  const changes = built.changes;

  try {
    if (changes.modelId) {
      const model = await prisma.assetModel.findUnique({ where: { id: Number(changes.modelId.to) } });
      if (!model) throw new ChangeRequestError("Model đã chọn không tồn tại.");
    }
    await assertNoDuplicate(assetId, changes.assetTag?.to, changes.serialNumber?.to);
  } catch (error) {
    if (error instanceof ChangeRequestError) return { error: error.message };
    throw error;
  }

  const photos = await extractHandoverPhotos(formData, CHANGE_REQUEST_PHOTO_MAX_COUNT);
  if (!photos.ok) return { error: photos.error };
  if (photos.buffers.length === 0) {
    return { error: "Bắt buộc đính kèm ít nhất 1 ảnh (tem S/N, hộp máy, màn hình thông tin cấu hình...)." };
  }

  let saved: { fileName: string; sizeBytes: number }[];
  try {
    saved = await saveChangeRequestPhotoFiles(photos.buffers);
  } catch (error) {
    console.error("CHANGE_REQUEST_PHOTO_SAVE_ERROR:", error);
    return { error: "Không lưu được ảnh lên máy chủ, vui lòng thử lại." };
  }

  let requestId: number;
  try {
    requestId = await prisma.$transaction(async (tx) => {
      // Khoá dòng thiết bị để 2 người bấm gửi cùng lúc không tạo 2 đề xuất.
      await tx.$executeRaw`SELECT 1 FROM "Asset" WHERE "id" = ${assetId} FOR UPDATE`;
      const pending = await tx.assetChangeRequest.findFirst({ where: { assetId, status: "PENDING" }, select: { id: true } });
      if (pending) throw new ChangeRequestError("Thiết bị này đang có 1 đề xuất chờ Admin duyệt — huỷ đề xuất đó trước khi gửi mới.");
      const created = await tx.assetChangeRequest.create({
        data: {
          assetId,
          changes: changes as Prisma.InputJsonValue,
          reason,
          requestedBy: currentUser.fullName,
          requestedById: currentUser.id,
          photos: { create: saved.map((s) => ({ fileName: s.fileName, sizeBytes: s.sizeBytes })) },
        },
      });
      return created.id;
    });
  } catch (error) {
    await removeChangeRequestPhotoFiles(saved.map((s) => s.fileName));
    if (error instanceof ChangeRequestError) return { error: error.message };
    throw error;
  }

  const labels = await modelLabelMap(
    [changes.modelId?.from, changes.modelId?.to].filter((v): v is number => typeof v === "number")
  );
  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Gửi đề xuất sửa thông tin thiết bị",
    targetType: "AssetChangeRequest",
    targetId: requestId,
    detail: `${asset.assetTag} (${asset.serialNumber}) — ${describeChanges(changes, (id) => labels.get(id) ?? `#${id}`)} — Lý do: ${reason}`,
  });

  redirect(withFlash(`/assets/${assetId}`, "change_request_sent"));
}

function readRequestId(formData: FormData) {
  const id = Number(formData.get("requestId"));
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function backUrl(formData: FormData, assetId: number) {
  return formData.get("returnTo") === "/change-requests" ? "/change-requests" : `/assets/${assetId}`;
}

/** Người gửi (hoặc Admin) huỷ đề xuất còn đang chờ. */
export async function cancelChangeRequestAction(formData: FormData) {
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_IT]);
  const requestId = readRequestId(formData);
  const request = await prisma.assetChangeRequest.findUnique({ where: { id: requestId }, include: { asset: true } });
  if (!request || request.status !== "PENDING") {
    redirect(`/change-requests?error=${encodeURIComponent("Đề xuất không còn chờ duyệt — tải lại trang.")}`);
  }
  const isAdmin = currentUser.role.name === ROLE_ADMIN;
  if (!isAdmin && request.requestedById !== currentUser.id) redirect(`/assets/${request.assetId}`);

  await prisma.assetChangeRequest.updateMany({
    where: { id: requestId, status: "PENDING" },
    data: { status: "CANCELLED", reviewedBy: currentUser.fullName, reviewedAt: new Date() },
  });
  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Huỷ đề xuất sửa thông tin thiết bị",
    targetType: "AssetChangeRequest",
    targetId: requestId,
    detail: `${request.asset.assetTag} (${request.asset.serialNumber})`,
  });
  redirect(withFlash(backUrl(formData, request.assetId), "change_request_cancelled"));
}

/** Admin duyệt: áp dụng thay đổi ngay + ghi lịch sử thiết bị (cũ -> mới). */
export async function approveChangeRequestAction(formData: FormData) {
  const currentUser = await requireRole([ROLE_ADMIN]);
  const requestId = readRequestId(formData);

  let result: { assetId: number; summary: string; label: string };
  try {
    result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "AssetChangeRequest" WHERE "id" = ${requestId} FOR UPDATE`;
      const request = await tx.assetChangeRequest.findUnique({ where: { id: requestId } });
      if (!request || request.status !== "PENDING") throw new ChangeRequestError("Đề xuất không còn chờ duyệt — tải lại trang.");
      await tx.$executeRaw`SELECT 1 FROM "Asset" WHERE "id" = ${request.assetId} FOR UPDATE`;
      const asset = await tx.asset.findUnique({ where: { id: request.assetId }, include: { accessories: { select: { name: true } } } });
      if (!asset) throw new ChangeRequestError("Thiết bị đã bị xoá.");

      const changes = parseChangeSet(request.changes);
      const stale = staleFields(toChangeSnapshot(asset), changes);
      if (stale.length > 0) {
        throw new ChangeRequestError(
          `Thông tin thiết bị đã thay đổi kể từ lúc gửi đề xuất (${stale.map((f) => CHANGE_FIELD_LABEL[f]).join(", ")}) — hãy Từ chối để IT gửi lại.`
        );
      }
      if (changes.modelId) {
        const model = await tx.assetModel.findUnique({ where: { id: Number(changes.modelId.to) } });
        if (!model) throw new ChangeRequestError("Model trong đề xuất không còn tồn tại — hãy Từ chối.");
      }
      await assertNoDuplicate(asset.id, changes.assetTag?.to, changes.serialNumber?.to);

      const data: Prisma.AssetUncheckedUpdateInput = {};
      for (const field of CHANGE_FIELDS) {
        const entry = changes[field];
        if (!entry) continue;
        if (isAccessoryField(field)) continue; // phụ kiện xử lý riêng bên dưới
        if (field === "modelId") data.modelId = Number(entry.to);
        else (data as Record<string, unknown>)[field] = entry.to === null ? null : String(entry.to);
      }
      if (Object.keys(data).length > 0) await tx.asset.update({ where: { id: asset.id }, data });
      for (const field of Object.keys(ACCESSORY_FIELDS) as (keyof typeof ACCESSORY_FIELDS)[]) {
        const entry = changes[field];
        if (!entry) continue;
        const name = ACCESSORY_FIELDS[field];
        await tx.assetAccessory.deleteMany({ where: { assetId: asset.id, name } });
        if (entry.to === YES) await tx.assetAccessory.create({ data: { assetId: asset.id, name, quantity: 1 } });
      }

      const ids = [changes.modelId?.from, changes.modelId?.to].filter((v): v is number => typeof v === "number");
      const models = ids.length
        ? await tx.assetModel.findMany({ where: { id: { in: ids } }, select: { id: true, brand: true, modelName: true } })
        : [];
      const summary = describeChanges(changes, (id) => {
        const m = models.find((x) => x.id === id);
        return m ? `${m.brand} ${m.modelName}` : `#${id}`;
      });

      await tx.assetHistory.create({
        data: {
          assetId: asset.id,
          action: HistoryAction.UPDATE,
          note: `Sửa thông tin theo đề xuất của ${request.requestedBy}: ${summary}`.slice(0, 2000),
          createdBy: currentUser.fullName,
        },
      });
      await tx.assetChangeRequest.update({
        where: { id: requestId },
        data: { status: "APPROVED", reviewedBy: currentUser.fullName, reviewedAt: new Date() },
      });
      return { assetId: asset.id, summary, label: `${asset.assetTag} (${asset.serialNumber})` };
    });
  } catch (error) {
    if (error instanceof ChangeRequestError) {
      redirect(`/change-requests?error=${encodeURIComponent(error.message)}`);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      redirect(`/change-requests?error=${encodeURIComponent("Asset Tag hoặc S/N mới vừa bị thiết bị khác dùng — hãy Từ chối.")}`);
    }
    throw error;
  }

  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Duyệt đề xuất sửa thông tin thiết bị",
    targetType: "Asset",
    targetId: result.assetId,
    detail: `${result.label} — ${result.summary}`,
  });
  redirect(withFlash(backUrl(formData, result.assetId), "change_request_approved"));
}

/** Admin từ chối — bắt buộc ghi lý do để IT biết sửa lại thế nào. */
export async function rejectChangeRequestAction(formData: FormData) {
  const currentUser = await requireRole([ROLE_ADMIN]);
  const requestId = readRequestId(formData);
  const note = String(formData.get("reason") || "").trim().slice(0, CHANGE_REASON_MAX);
  if (note.length < CHANGE_REASON_MIN) {
    redirect(`/change-requests?error=${encodeURIComponent(`Vui lòng ghi lý do từ chối (ít nhất ${CHANGE_REASON_MIN} ký tự).`)}`);
  }
  const request = await prisma.assetChangeRequest.findUnique({ where: { id: requestId }, include: { asset: true } });
  if (!request || request.status !== "PENDING") {
    redirect(`/change-requests?error=${encodeURIComponent("Đề xuất không còn chờ duyệt — tải lại trang.")}`);
  }
  await prisma.assetChangeRequest.updateMany({
    where: { id: requestId, status: "PENDING" },
    data: { status: "REJECTED", reviewedBy: currentUser.fullName, reviewedAt: new Date(), reviewNote: note },
  });
  await createAuditLog({
    actorName: currentUser.fullName,
    action: "Từ chối đề xuất sửa thông tin thiết bị",
    targetType: "AssetChangeRequest",
    targetId: requestId,
    detail: `${request.asset.assetTag} (${request.asset.serialNumber}) — Lý do: ${note}`,
  });
  redirect(withFlash(backUrl(formData, request.assetId), "change_request_rejected"));
}
