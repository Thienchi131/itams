import AppLayout from "../../../components/AppLayout";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getInboxLine, requirePurchaseAccess } from "@/modules/purchase/purchase-order.service";
import {
  normalizeSupplyName,
  PURCHASE_ITEM_TYPE_LABEL,
  remainingQty,
} from "@/modules/purchase/purchase-order.helpers";
import { ReportIssueForm, SerialEntryForm, SupplyConfirmForm } from "../InboxLineForms";

// IT xử lý 1 dòng hàng order đã về. KHÔNG hiển thị giá.
export default async function PurchaseInboxLinePage({ params }: { params: Promise<{ lineId: string }> }) {
  const currentUser = await requirePurchaseAccess("purchaseInbox");
  const { lineId: raw } = await params;
  const lineId = Number(raw);
  if (!Number.isInteger(lineId) || lineId <= 0) notFound();

  const line = await getInboxLine(lineId);
  // Ngoài phạm vi kho -> 404 (không lộ là có tồn tại).
  if (
    !line ||
    line.warehouseId === null ||
    (currentUser.regionWarehouseIds && !currentUser.regionWarehouseIds.includes(line.warehouseId))
  ) {
    notFound();
  }

  const remaining = remainingQty(line);
  const status = line.purchaseOrder.status;
  // Sai lệch tính theo từng dòng: phiếu NEEDS_FIX vẫn nhập được các dòng không bị báo.
  const waitingFix = Boolean(line.issueNote);
  const inReceiving = status === "RECEIVED" || status === "NEEDS_FIX";
  const canProcess = inReceiving && !waitingFix && remaining > 0;

  const warehouseSupplies =
    line.itemType === "SUPPLY"
      ? await prisma.supply.findMany({
          where: { warehouseId: line.warehouseId },
          select: { id: true, code: true, name: true, unit: true, quantity: true },
          orderBy: { name: "asc" },
        })
      : [];
  const key = normalizeSupplyName(line.itemLabel);
  const suggested =
    (line.supplyId && warehouseSupplies.find((s) => s.id === line.supplyId)) ||
    warehouseSupplies.find((s) => normalizeSupplyName(s.name) === key) ||
    null;

  return (
    <AppLayout>
      <Link
        href="/purchase-orders/inbox"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft size={16} />
        Quay lại Hàng order về kho
      </Link>

      <div className="mb-6 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-5 shadow-sm">
        <p className="text-xs font-bold uppercase text-slate-400">
          {PURCHASE_ITEM_TYPE_LABEL[line.itemType]} · Phiếu {line.purchaseOrder.orderNo}
        </p>
        <h2 className="mt-1 text-2xl font-bold text-slate-900">{line.itemLabel}</h2>
        <div className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
          <p>Kho nhận: <b className="text-slate-800">{line.warehouseLabel}</b></p>
          <p>
            Đã nhập: <b className="text-slate-800">{line.doneQty}/{line.quantity}</b> {line.unit ?? ""}
          </p>
          <p>NCC: <b className="text-slate-800">{line.purchaseOrder.vendorName ?? "-"}</b></p>
          <p>Xác nhận hàng về: <b className="text-slate-800">{line.purchaseOrder.receivedBy ?? "-"}</b></p>
        </div>
        {line.note && <p className="mt-2 text-sm text-slate-500">Ghi chú thu mua: {line.note}</p>}
        {line.purchaseOrder.note && <p className="mt-1 text-sm text-slate-500">Ghi chú phiếu: {line.purchaseOrder.note}</p>}
      </div>

      {waitingFix && (
        <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          Dòng này đang chờ thu mua sửa sai lệch (kho báo: {line.issueNote}). Khi thu mua gửi lại, dòng này
          sẽ nhập được tiếp. Các dòng khác của phiếu vẫn nhập bình thường.
        </div>
      )}

      {!canProcess && !waitingFix && (
        <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          Dòng này không còn gì cần nhập.
        </div>
      )}

      {canProcess && (
        <section className="mb-6 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-5 shadow-sm">
          <h3 className="mb-4 text-lg font-bold text-slate-900">
            {line.itemType === "ASSET" ? "Nhập S/N thiết bị" : "Xác nhận nhập vật tư"}
          </h3>
          {line.itemType === "ASSET" ? (
            line.model ? (
              <SerialEntryForm
                key={remaining /* nhập xong 1 đợt -> form mới, sạch ô */}
                lineId={line.id}
                remaining={remaining}
                modelLabel={line.itemLabel}
                isApple={line.model.brand.trim().toLowerCase() === "apple"}
                defaultWarrantyMonths={line.warrantyMonths}
              />
            ) : (
              <p className="text-sm text-rose-600">
                Model của dòng này đã bị xoá/gộp — bấm Báo sai lệch để thu mua chọn lại model.
              </p>
            )
          ) : (
            <SupplyConfirmForm
              lineId={line.id}
              remaining={remaining}
              unit={line.unit ?? ""}
              supplies={warehouseSupplies}
              suggestedSupplyId={suggested ? suggested.id : null}
            />
          )}
        </section>
      )}

      {canProcess && <ReportIssueForm lineId={line.id} />}
    </AppLayout>
  );
}
