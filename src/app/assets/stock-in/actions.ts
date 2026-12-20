"use server";

import { prisma } from "@/lib/prisma";
import { StockInType } from "@prisma/client";
import {
  createStockInRecords,
  findDuplicateSerials,
} from "@/modules/asset/stock-in.service";
import { redirect } from "next/navigation";
import { requireRole, assertWarehouseScope } from "@/modules/auth/auth.service";
import { ROLE_ADMIN, ROLE_IT } from "@/modules/auth/permissions";
import { withFlash } from "@/lib/flash";

function addMonths(date: Date, months: number) {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

// Khớp đúng 3 lựa chọn ở dropdown "Lý do thu hồi" trong StockInForm.tsx —
// chỉ lưu nhãn tiếng Việt vào AssetHistory.note (không thêm cột DB riêng cho
// lý do vì đây chỉ là 1 dòng mô tả bối cảnh, không cần lọc/thống kê riêng).
const RETURN_REASON_LABELS: Record<string, string> = {
  MAINTENANCE: "Bảo trì/bảo hành",
  TRANSFER: "Luân chuyển",
  RESIGNED: "Nghỉ việc",
};

/**
 * Server action gọi trực tiếp từ client (không qua <form>) để preview trùng
 * ngay khi user rời khỏi ô nhập Serial Number, trước khi họ bấm Lưu phiếu.
 */
export async function checkDuplicateSerialsAction(serialNumbers: string[]) {
  await requireRole([ROLE_ADMIN, ROLE_IT]);
  return findDuplicateSerials(serialNumbers);
}

type StockInLine = {
  modelId: number;
  serialNumbers: string[];
  hasAdapter: boolean;
  hasCable: boolean;
  // Tình trạng lúc nhập kho — DAMAGED nghĩa là máy về/thu hồi đã hỏng ngay,
  // cần chuyển thẳng sang trạng thái Bảo trì (REPAIR) thay vì Trong kho, để
  // không bị tính vào tồn kho khả dụng và hiện ở trang Theo dõi sửa chữa.
  condition: "GOOD" | "DAMAGED";
  damagedNote: string;
};

export type StockInState = { error: string } | null;

export async function createStockInAction(
  _prevState: StockInState,
  formData: FormData
): Promise<StockInState> {
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_IT]);

  const vendorName = String(formData.get("vendorName") || "").trim();
  const submittedWarehouseCode = String(formData.get("warehouseCode") || "").trim();

  // Trước đây field này bị bỏ qua, luôn hardcode NEW_PURCHASE dù radio
  // "Thu hồi" hiển thị có thể chọn — giờ đọc đúng giá trị user chọn.
  const stockInType =
    String(formData.get("stockInType") || "") === "RETURNED"
      ? StockInType.RETURNED
      : StockInType.NEW_PURCHASE;

  // Bảo hành chỉ áp dụng cho thiết bị MỚI (Thu hồi coi như hết/không còn bảo
  // hành mới) — user chọn số tháng (12/24/36), ngày hết hạn được HỆ THỐNG
  // tự tính = ngày nhập kho + số tháng, không cho tự gõ ngày để tránh nhập
  // sai/lệch với ngày nhập thật. Bỏ qua hoàn toàn nếu là Thu hồi, kể cả khi
  // client lỡ gửi kèm giá trị này.
  const warrantyMonthsRaw = String(formData.get("warrantyMonths") || "").trim();

  // Bắt buộc chọn thời hạn bảo hành khi nhập Thiết bị mới — chặn cả ở server
  // (không chỉ tin validate phía client) để tránh trường hợp gửi thẳng
  // request bỏ qua form.
  if (stockInType === StockInType.NEW_PURCHASE && !warrantyMonthsRaw) {
    return { error: "Vui lòng chọn thời hạn bảo hành cho thiết bị mới." };
  }

  const warrantyMonths =
    stockInType === StockInType.NEW_PURCHASE && warrantyMonthsRaw
      ? Number(warrantyMonthsRaw)
      : null;

  // Chỉ có ý nghĩa khi nhập kho dạng Thu hồi — ghi lại hiện trạng thiết bị
  // lúc thu về (trầy xước, chai pin, thiếu phụ kiện...) để IT theo dõi
  // trước khi cấp lại cho người khác.
  const conditionNote = String(formData.get("conditionNote") || "").trim();

  // Thu hồi từ ai + lý do — bắt buộc khi Thu hồi (chặn cả server, không chỉ
  // tin validate phía client), để mọi thiết bị nhập dạng Thu hồi đều có
  // nguồn gốc rõ ràng thay vì chỉ có ghi chú tình trạng chung chung.
  const returnedFromEmployeeIdRaw = String(
    formData.get("returnedFromEmployeeId") || ""
  ).trim();
  const returnReasonCode = String(formData.get("returnReason") || "").trim();

  if (stockInType === StockInType.RETURNED) {
    if (!returnedFromEmployeeIdRaw || !RETURN_REASON_LABELS[returnReasonCode]) {
      return {
        error: "Vui lòng chọn nhân viên đã thu hồi thiết bị và lý do thu hồi.",
      };
    }
  }

  const returnedFromEmployee =
    stockInType === StockInType.RETURNED
      ? await prisma.employee.findUnique({
          where: { id: Number(returnedFromEmployeeIdRaw) },
        })
      : null;

  if (stockInType === StockInType.RETURNED && !returnedFromEmployee) {
    return { error: "Nhân viên đã chọn ở mục Thu hồi từ ai không tồn tại." };
  }

  // 1 phiếu nhập có thể gồm NHIỀU model khác nhau (VD: lô hàng về vừa có
  // MacBook vừa có iPhone) — mỗi "dòng" tự chọn Model + phụ kiện + danh
  // sách Serial riêng, gửi lên dưới dạng JSON thay vì field cố định vì số
  // dòng thay đổi tuỳ user thêm/bớt.
  let rawLines: {
    modelId: string | number;
    serialNumbers: string[];
    hasAdapter: boolean;
    hasCable: boolean;
    condition?: string;
    damagedNote?: string;
  }[] = [];

  try {
    rawLines = JSON.parse(String(formData.get("linesJson") || "[]"));
  } catch {
    return { error: "Dữ liệu form không hợp lệ, vui lòng thử lại." };
  }

  const lines: StockInLine[] = rawLines
    .map((line) => ({
      modelId: Number(line.modelId),
      serialNumbers: (Array.isArray(line.serialNumbers) ? line.serialNumbers : [])
        .map((s) => String(s || "").trim().toUpperCase())
        .filter(Boolean),
      hasAdapter: Boolean(line.hasAdapter),
      hasCable: Boolean(line.hasCable),
      condition: (line.condition === "DAMAGED" ? "DAMAGED" : "GOOD") as
        | "GOOD"
        | "DAMAGED",
      damagedNote: String(line.damagedNote || "").trim(),
    }))
    .filter((line) => line.modelId && line.serialNumbers.length > 0);

  if (lines.length === 0) {
    return {
      error: "Vui lòng chọn ít nhất 1 Model và nhập Serial Number cho model đó.",
    };
  }

  if (!submittedWarehouseCode) {
    return { error: "Vui lòng chọn kho nhập" };
  }

  const allSerialNumbers = lines.flatMap((line) => line.serialNumbers);

  // Chặn trùng Serial Number TRƯỚC khi tạo bất kỳ gì (gộp chung tất cả các
  // dòng/model lại để kiểm tra 1 lượt) — vừa tránh lỗi crash giữa chừng do
  // vi phạm ràng buộc unique ở DB, vừa báo rõ serial nào bị trùng.
  const { duplicatedInInput, existingInSystem } = await findDuplicateSerials(
    allSerialNumbers
  );

  if (duplicatedInInput.length > 0 || existingInSystem.length > 0) {
    const parts: string[] = [];

    if (duplicatedInInput.length > 0) {
      parts.push(`Bị lặp trong danh sách vừa nhập: ${duplicatedInInput.join(", ")}`);
    }

    if (existingInSystem.length > 0) {
      parts.push(`Đã tồn tại trong hệ thống: ${existingInSystem.join(", ")}`);
    }

    return { error: `Phát hiện Serial Number trùng — ${parts.join(" | ")}` };
  }

  const warehouse = await prisma.warehouse.findUnique({
    where: { code: submittedWarehouseCode },
  });

  if (!warehouse) {
    return { error: "Kho không tồn tại" };
  }

  // IT bị gán Region chỉ được nhập vào 1 kho thuộc Region đó ở server —
  // không tin warehouseCode gửi từ client, tránh nhập nhầm/cố tình nhập lẫn
  // kho ngoài Region.
  assertWarehouseScope(currentUser, warehouse.id);

  const models = await prisma.assetModel.findMany({
    where: { id: { in: lines.map((line) => line.modelId) } },
  });

  const modelsById = new Map(models.map((model) => [model.id, model]));

  for (const line of lines) {
    if (!modelsById.has(line.modelId)) {
      return { error: "Có Model không tồn tại trong danh sách đã chọn." };
    }
  }

  // Dùng CHUNG đúng 1 mốc thời gian "ngày nhập kho" cho slip, purchaseDate
  // của từng asset, và làm mốc bắt đầu tính hạn bảo hành — tránh mỗi chỗ tự
  // gọi new Date() lệch nhau vài mili-giây rồi tính bảo hành sai lệch ngày.
  const stockInDate = new Date();
  const warrantyEndDate =
    warrantyMonths !== null ? addMonths(stockInDate, warrantyMonths) : null;

  // Bọc transaction: nếu có gì lỗi giữa chừng (VD: 2 user cùng nhập trùng
  // serial trong tích tắc, va chạm với ràng buộc unique) thì rollback sạch,
  // không để lại phiếu/thiết bị tạo dở dang.
  // Logic tạo phiếu + thiết bị + lịch sử + bảo hành + phụ kiện dùng CHUNG với
  // luồng nhập S/N từ Order thu mua — xem createStockInRecords().
  await prisma.$transaction(async (tx) => {
    await createStockInRecords(tx, {
      stockInDate,
      stockInType,
      vendorName,
      warehouseId: warehouse.id,
      slipNote: `Import ${allSerialNumbers.length} devices (${lines.length} model) from stock-in form`,
      createdBy: currentUser.fullName,
      warrantyEndDate,
      conditionNote,
      returnedFrom:
        stockInType === StockInType.RETURNED && returnedFromEmployee
          ? {
              id: returnedFromEmployee.id,
              fullName: returnedFromEmployee.fullName,
              employeeCode: returnedFromEmployee.employeeCode,
              reasonLabel: RETURN_REASON_LABELS[returnReasonCode],
            }
          : null,
      lines: lines.map((line) => ({ ...line, model: modelsById.get(line.modelId)! })),
    });
  });

  redirect(withFlash("/assets", "stock_in_created"));
}