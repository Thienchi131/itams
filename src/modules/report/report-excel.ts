import ExcelJS from "exceljs";
import { STOCK_IN_TYPE_LABEL } from "@/modules/asset/asset.helpers";
import type { getIssuedReport, getStockInReport, ReportPeriod } from "./report.service";

type StockInReport = Awaited<ReturnType<typeof getStockInReport>>;
type IssuedReport = Awaited<ReturnType<typeof getIssuedReport>>;

// File Excel báo cáo Nhập - Xuất: CÙNG dữ liệu trang /reports đang hiển thị
// (cùng kỳ, cùng bộ lọc kho/khu vực, cùng phạm vi kho của người xem) — tách
// thành 5 sheet để kế toán/FC lọc, cộng, pivot tiếp trong Excel.
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
const DATE_FORMAT = "dd/mm/yyyy";

function addTable(
  wb: ExcelJS.Workbook,
  name: string,
  columns: { header: string; key: string; width: number; numFmt?: string }[],
  rows: Record<string, unknown>[]
) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  ws.addRows(rows);
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = HEADER_FILL;
  header.alignment = { vertical: "middle" };
  header.height = 22;
  columns.forEach((c, i) => {
    if (c.numFmt) ws.getColumn(i + 1).numFmt = c.numFmt;
  });
  if (rows.length > 0) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  }
  return ws;
}

// Xuất riêng 1 mục của trang Báo cáo (nút "Xuất Excel" cạnh từng bảng).
// Không truyền = xuất cả file 5 sheet như trước.
export const REPORT_SECTIONS = {
  byModel: { sheet: "Nhập theo model", file: "NhapTheoModel" },
  stockInItems: { sheet: "DS đã nhập", file: "DSDaNhap" },
  byEmployee: { sheet: "Cấp phát theo NV", file: "CapPhatTheoNV" },
  issuedItems: { sheet: "DS đã cấp phát", file: "DSDaCapPhat" },
} as const;
export type ReportSection = keyof typeof REPORT_SECTIONS;

export function parseReportSection(value: string | null): ReportSection | null {
  return value && value in REPORT_SECTIONS ? (value as ReportSection) : null;
}

export async function buildReportWorkbook(input: {
  period: ReportPeriod;
  scopeLabel: string;
  stockIn: StockInReport;
  issued: IssuedReport;
  exportedBy: string;
  section?: ReportSection | null;
}): Promise<Buffer> {
  const { period, scopeLabel, stockIn, issued, exportedBy, section } = input;
  const wb = new ExcelJS.Workbook();
  wb.creator = "ITAMS";
  wb.created = new Date();

  // 1. Tổng quan
  const summary = wb.addWorksheet("Tổng quan");
  summary.columns = [{ width: 34 }, { width: 22 }];
  const lines: [string, string | number][] = [
    ["BÁO CÁO NHẬP - XUẤT THIẾT BỊ", ""],
    ["Kỳ báo cáo", period.label],
    ["Phạm vi kho", scopeLabel],
    ["Người xuất", exportedBy],
    ["Thời điểm xuất", new Date().toLocaleString("vi-VN")],
    ["", ""],
    ["Tổng thiết bị đã nhập kho", stockIn.totalCount],
    ...stockIn.byStockInType.map((t): [string, number] => [`   • ${t.label}`, t.quantity]),
    ["", ""],
    ["Tổng thiết bị đã cấp phát", issued.totalCount],
    ...issued.byReason.map((r): [string, number] => [`   • ${r.label}`, r.quantity]),
  ];
  lines.forEach((line) => summary.addRow(line));
  summary.getRow(1).font = { bold: true, size: 14 };
  summary.getColumn(2).alignment = { horizontal: "left" };
  for (const rowNo of [7, 8 + stockIn.byStockInType.length + 1]) {
    summary.getRow(rowNo).font = { bold: true };
  }

  // 2. Nhập kho theo model
  addTable(
    wb,
    "Nhập theo model",
    [
      { header: "Model", key: "model", width: 46 },
      { header: "Hãng", key: "brand", width: 16 },
      { header: "Loại thiết bị", key: "category", width: 18 },
      { header: "Số lượng nhập", key: "qty", width: 14 },
    ],
    stockIn.byModel.map((m) => ({
      model: m.modelName,
      brand: m.brand,
      category: m.categoryName ?? "",
      qty: m.quantity,
    }))
  );

  // 3. Danh sách thiết bị đã nhập
  addTable(
    wb,
    "DS đã nhập",
    [
      { header: "Ngày nhập", key: "date", width: 13, numFmt: DATE_FORMAT },
      { header: "Serial", key: "serial", width: 18 },
      { header: "Asset Tag", key: "tag", width: 20 },
      { header: "Hãng", key: "brand", width: 14 },
      { header: "Model", key: "model", width: 42 },
      { header: "Kho", key: "warehouse", width: 22 },
      { header: "Loại phiếu", key: "type", width: 12 },
      { header: "Thu hồi từ", key: "from", width: 24 },
      { header: "Số phiếu nhập", key: "slip", width: 18 },
    ],
    stockIn.items.map((item) => ({
      date: item.stockInSlip.stockInDate,
      serial: item.asset.serialNumber,
      tag: item.asset.assetTag,
      brand: item.asset.model.brand,
      model: item.asset.model.modelName,
      warehouse: item.asset.warehouse ? `${item.asset.warehouse.code} - ${item.asset.warehouse.name}` : "",
      type: STOCK_IN_TYPE_LABEL[item.stockInSlip.stockInType] ?? item.stockInSlip.stockInType,
      from: item.recalledFromEmployee
        ? `${item.recalledFromEmployee.fullName} (${item.recalledFromEmployee.employeeCode})`
        : "",
      slip: item.stockInSlip.slipNo,
    }))
  );

  // 4. Cấp phát theo nhân viên
  addTable(
    wb,
    "Cấp phát theo NV",
    [
      { header: "Nhân viên", key: "name", width: 30 },
      { header: "Team", key: "team", width: 20 },
      { header: "Số lượng nhận", key: "qty", width: 14 },
    ],
    issued.byEmployee.map((e) => ({ name: e.fullName, team: e.teamName ?? "", qty: e.quantity }))
  );

  // 5. Danh sách thiết bị đã cấp phát
  addTable(
    wb,
    "DS đã cấp phát",
    [
      { header: "Ngày cấp", key: "date", width: 13, numFmt: DATE_FORMAT },
      { header: "Serial", key: "serial", width: 18 },
      { header: "Asset Tag", key: "tag", width: 20 },
      { header: "Hãng", key: "brand", width: 14 },
      { header: "Model", key: "model", width: 42 },
      { header: "Nhân viên nhận", key: "employee", width: 26 },
      { header: "Mã NV", key: "code", width: 16 },
      { header: "Team", key: "team", width: 18 },
      { header: "Kho", key: "warehouse", width: 22 },
      { header: "Loại cấp phát", key: "reason", width: 28 },
      { header: "Người cấp", key: "by", width: 18 },
      { header: "Ghi chú đầy đủ", key: "note", width: 60 },
    ],
    issued.items.map((h) => ({
      date: h.createdAt,
      serial: h.asset.serialNumber,
      tag: h.asset.assetTag,
      brand: h.asset.model.brand,
      model: h.asset.model.modelName,
      employee: h.employee?.fullName ?? "",
      code: h.employee?.employeeCode ?? "",
      team: h.employee?.team?.name ?? "",
      warehouse: h.asset.warehouse ? `${h.asset.warehouse.code} - ${h.asset.warehouse.name}` : "",
      reason: h.reason,
      by: h.createdBy ?? "",
      note: h.note ?? "",
    }))
  );

  if (section) {
    const keep = REPORT_SECTIONS[section].sheet;
    for (const ws of [...wb.worksheets]) {
      if (ws.name !== keep) wb.removeWorksheet(ws.id);
    }
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
