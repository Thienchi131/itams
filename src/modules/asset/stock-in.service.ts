import { prisma } from "@/lib/prisma";
import { AssetStatus, HistoryAction, StockInType } from "@prisma/client";
import type { AssetModel, Prisma } from "@prisma/client";
import { generateUniqueAssetTag } from "@/modules/asset/asset-tag";
import { STOCK_IN_TYPE_LABEL } from "@/modules/asset/asset.helpers";

// Logic nhập kho thiết bị dùng CHUNG cho:
//   - Phiếu nhập thiết bị (/assets/stock-in, createStockInAction)
//   - IT nhập S/N cho dòng Order thu mua đã về (purchase-orders/inbox)
// Tách nguyên văn từ createStockInAction (12/2026) — KHÔNG đổi hành vi.

/**
 * Kiểm tra trùng Serial Number — dùng cho preview ngay trong form (gọi từ
 * client trước khi submit) lẫn validate chặn thật ở createStockInAction.
 * Trả về 2 danh sách riêng: serial bị lặp NGAY TRONG những dòng vừa nhập,
 * và serial đã tồn tại sẵn trong hệ thống (thiết bị khác đã dùng rồi).
 */
export async function findDuplicateSerials(serialNumbers: string[]) {
  const seen = new Set<string>();
  const duplicatedInInput = new Set<string>();

  for (const serial of serialNumbers) {
    const key = serial.trim().toLowerCase();
    if (!key) continue;

    if (seen.has(key)) {
      duplicatedInInput.add(serial.trim());
    }

    seen.add(key);
  }

  const uniqueInput = [...new Set(serialNumbers.map((s) => s.trim()).filter(Boolean))];

  const existing = uniqueInput.length
    ? await prisma.asset.findMany({
        where: {
          OR: uniqueInput.map((serial) => ({
            serialNumber: { equals: serial, mode: "insensitive" as const },
          })),
        },
        select: { serialNumber: true },
      })
    : [];

  return {
    duplicatedInInput: [...duplicatedInInput],
    existingInSystem: existing.map((a) => a.serialNumber),
  };
}

export type StockInRecordLine = {
  model: AssetModel;
  serialNumbers: string[];
  hasAdapter: boolean;
  hasCable: boolean;
  condition: "GOOD" | "DAMAGED";
  damagedNote: string;
};

export type StockInRecordInput = {
  stockInDate: Date;
  stockInType: StockInType;
  vendorName: string;
  warehouseId: number;
  slipNote: string;
  createdBy: string;
  warrantyEndDate: Date | null;
  conditionNote: string;
  // Chỉ khi Thu hồi: thu hồi từ ai + nhãn lý do.
  returnedFrom: {
    id: number;
    fullName: string;
    employeeCode: string | null;
    reasonLabel: string;
  } | null;
  lines: StockInRecordLine[];
  // Phiếu nhập sinh ra từ dòng Order thu mua (null với phiếu tạo tay).
  purchaseOrderLineId?: number | null;
};

/**
 * Tạo 1 phiếu nhập + toàn bộ thiết bị (kèm lịch sử, bảo hành, phụ kiện) —
 * PHẢI gọi trong prisma.$transaction. Người gọi tự kiểm quyền, phạm vi kho,
 * trùng serial, model tồn tại TRƯỚC khi gọi.
 */
export async function createStockInRecords(
  tx: Prisma.TransactionClient,
  input: StockInRecordInput
): Promise<{ slipId: number; assetCount: number }> {
  let assetCount = 0;
  const slip = await tx.stockInSlip.create({
    data: {
      slipNo: `PN-${Date.now()}`,
      stockInDate: input.stockInDate,
      stockInType: input.stockInType,
      vendorName: input.vendorName,
      warehouseId: input.warehouseId,
      note: input.slipNote,
      createdBy: input.createdBy,
      purchaseOrderLineId: input.purchaseOrderLineId ?? null,
    },
  });

  const usedTags = new Set<string>();

  for (const line of input.lines) {
    const model = line.model;
    const isDamaged = line.condition === "DAMAGED";

    // Tình trạng lúc nhập ưu tiên hơn ghi chú Thu hồi chung của cả phiếu —
    // dòng bị đánh dấu Hư hỏng thì dùng đúng mô tả hư hỏng của dòng đó.
    const conditionText = isDamaged
      ? line.damagedNote || "Hư hỏng lúc nhập kho"
      : input.stockInType === StockInType.RETURNED && input.conditionNote
      ? input.conditionNote
      : "Good";

    for (const serialNumber of line.serialNumbers) {
      assetCount++;
      const asset = await tx.asset.create({
        data: {
          assetTag: await generateUniqueAssetTag(tx, usedTags),
          serialNumber,
          modelId: model.id,
          actualCpu: model.defaultCpu,
          actualRam: model.defaultRam,
          actualStorage: model.defaultStorage,
          actualScreen: model.defaultScreen,
          actualGpu: model.defaultGpu,
          condition: conditionText,
          // Máy đánh dấu Hư hỏng lúc nhập chuyển thẳng vào Bảo trì (REPAIR)
          // thay vì Trong kho — không bị tính vào tồn kho khả dụng, và IT
          // theo dõi tiếp ở trang Theo dõi sửa chữa cho tới khi sửa xong.
          status: isDamaged ? AssetStatus.REPAIR : AssetStatus.IN_STOCK,
          warehouseId: input.warehouseId,
          purchaseDate: input.stockInDate,
        },
      });

      await tx.stockInItem.create({
        data: {
          stockInSlipId: slip.id,
          assetId: asset.id,
        },
      });

      // Ghi lịch sử action=STOCK_IN ngay lúc tạo thiết bị — trước đây chỉ
      // có StockInSlip/StockInItem (không hiện trong Timeline của thiết
      // bị, vì Timeline chỉ đọc từ AssetHistory) ghi lại lô nhập, còn bản
      // thân từng thiết bị thì KHÔNG có dòng lịch sử nào cho biết nó được
      // tạo lúc nào/bởi ai, TRỪ KHI rơi vào 1 trong 2 case REPAIR/RETURN
      // ngay bên dưới. Hậu quả: thiết bị nhập kho bình thường (Mua mới,
      // tình trạng Good) mà sau đó có luân chuyển/bàn giao thì Timeline
      // hiện ra như thể "sinh ra" đúng ngay từ dòng luân chuyển/bàn giao
      // đầu tiên đó — trông như bị mất log, dù thực ra log tạo ban đầu
      // chưa từng được ghi. Thêm dòng này để mọi thiết bị luôn có ít nhất
      // 1 dòng "Nhập kho" làm mốc đầu Timeline, khớp với cách import Excel
      // đã làm từ trước (xem assets/import/actions.ts).
      await tx.assetHistory.create({
        data: {
          assetId: asset.id,
          action: HistoryAction.STOCK_IN,
          toWarehouseId: input.warehouseId,
          note: `Nhập kho — ${STOCK_IN_TYPE_LABEL[input.stockInType]}${
            input.vendorName ? ` · NCC: ${input.vendorName}` : ""
          }`,
          createdBy: input.createdBy,
        },
      });

      // Ghi lịch sử action=REPAIR ngay lúc nhập để trang Theo dõi sửa chữa
      // (getAssetsInRepair) tính được daysInRepair/lý do/người gửi đúng
      // ngay từ đầu, thay vì phải chờ ai đó gửi sửa chữa thủ công sau.
      if (isDamaged) {
        await tx.assetHistory.create({
          data: {
            assetId: asset.id,
            action: HistoryAction.REPAIR,
            toWarehouseId: input.warehouseId,
            note: line.damagedNote || "Hư hỏng ngay lúc nhập kho",
            createdBy: input.createdBy,
          },
        });
      }

      // Nhập dạng Thu hồi — ghi lại rõ nguồn gốc (thu hồi từ ai, lý do gì)
      // vào Timeline của thiết bị, để sau này tra lại vẫn biết máy này về
      // kho từ đâu thay vì chỉ thấy "Nhập kho" trống trơn. Tách riêng khỏi
      // history REPAIR ở trên — 1 thiết bị Thu hồi mà về luôn bị hư vẫn cần
      // đủ cả 2 dòng lịch sử (Thu hồi + Hư hỏng), không loại trừ nhau.
      if (input.returnedFrom) {
        await tx.assetHistory.create({
          data: {
            assetId: asset.id,
            action: HistoryAction.RETURN,
            fromEmployeeId: input.returnedFrom.id,
            toWarehouseId: input.warehouseId,
            note: `Thu hồi từ ${input.returnedFrom.fullName} (${
              input.returnedFrom.employeeCode
            }) — Lý do: ${input.returnedFrom.reasonLabel}${
              input.conditionNote ? ` · Ghi chú: ${input.conditionNote}` : ""
            }`,
            createdBy: input.createdBy,
          },
        });
      }

      if (input.warrantyEndDate) {
        await tx.assetWarranty.create({
          data: {
            assetId: asset.id,
            provider: input.vendorName || null,
            startDate: input.stockInDate,
            endDate: input.warrantyEndDate,
          },
        });
      }

      const accessories = [];

      if (line.hasAdapter) {
        accessories.push({
          assetId: asset.id,
          name: "Adapter",
          quantity: 1,
        });
      }

      if (line.hasCable) {
        accessories.push({
          assetId: asset.id,
          name: "Cáp sạc",
          quantity: 1,
        });
      }

      if (accessories.length > 0) {
        await tx.assetAccessory.createMany({
          data: accessories,
        });
      }
    }
  }

  return { slipId: slip.id, assetCount };
}
