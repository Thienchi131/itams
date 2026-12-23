import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireLogin } from "@/modules/auth/auth.service";
import { resolveWarehouseFilter } from "@/modules/warehouse/warehouse.service";
import { getIssuedReport, getStockInReport, resolvePeriod } from "@/modules/report/report.service";
import { buildReportWorkbook, parseReportSection, REPORT_SECTIONS } from "@/modules/report/report-excel";

// Xuất Excel trang Báo cáo Nhập - Xuất — đọc ĐÚNG các tham số như
// reports/page.tsx (mode/year/month/warehouseId/regionId) và đi qua
// resolveWarehouseFilter() nên tôn trọng phạm vi kho của người xem như trang.
export async function GET(request: NextRequest) {
  const currentUser = await requireLogin();
  const params = request.nextUrl.searchParams;

  const now = new Date();
  const mode: "month" | "year" = params.get("mode") === "year" ? "year" : "month";
  const year = Number(params.get("year")) || now.getFullYear();
  const month = Number(params.get("month")) || now.getMonth() + 1;
  const period = resolvePeriod(mode, year, month);
  const section = parseReportSection(params.get("section"));

  const { selectedWarehouseId, selectedRegion, effectiveWarehouseIds } = await resolveWarehouseFilter(
    currentUser.regionWarehouseIds,
    params.get("warehouseId") ?? undefined,
    params.get("regionId") ?? undefined
  );

  const [stockIn, issued, warehouse] = await Promise.all([
    getStockInReport(period, effectiveWarehouseIds),
    getIssuedReport(period, effectiveWarehouseIds),
    selectedWarehouseId
      ? prisma.warehouse.findUnique({ where: { id: selectedWarehouseId }, select: { code: true, name: true } })
      : null,
  ]);

  const scopeLabel = warehouse
    ? `Kho ${warehouse.code} - ${warehouse.name}`
    : selectedRegion
      ? `Khu vực ${selectedRegion.name}`
      : currentUser.regionWarehouseIds
        ? "Tất cả kho trong phạm vi được phân quyền"
        : "Tất cả kho";

  const buffer = await buildReportWorkbook({
    period,
    scopeLabel,
    stockIn,
    issued,
    exportedBy: currentUser.fullName,
    section,
  });

  const periodPart = mode === "month" ? `${year}-${String(month).padStart(2, "0")}` : `${year}`;
  const scopePart = warehouse ? `_${warehouse.code.replace(/[^\w-]/g, "")}` : "";
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="ITAMS_BaoCao_${section ? REPORT_SECTIONS[section].file : "NhapXuat"}_${periodPart}${scopePart}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
