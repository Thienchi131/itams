import AppLayout from "../../components/AppLayout";
import Link from "next/link";
import { ArrowRight, PackageOpen, TriangleAlert } from "lucide-react";
import LocalDateTime from "../../components/LocalDateTime";
import { getInboxLines, requirePurchaseAccess } from "@/modules/purchase/purchase-order.service";
import {
  isEntryOverdue,
  PURCHASE_ENTRY_DUE_DAYS,
  PURCHASE_ITEM_TYPE_LABEL,
  remainingQty,
} from "@/modules/purchase/purchase-order.helpers";

// Phía IT kho: hàng order thu mua đã xác nhận về, thuộc kho mình phụ trách.
// KHÔNG hiển thị giá (getInboxLines không select unitPrice).
export default async function PurchaseInboxPage() {
  const currentUser = await requirePurchaseAccess("purchaseInbox");
  const lines = await getInboxLines(currentUser.regionWarehouseIds);
  const now = new Date();
  // Dòng quá hạn lên đầu để IT xử lý trước.
  const overdueIds = new Set(
    lines
      .filter((line) => isEntryOverdue({ ...line, orderStatus: line.purchaseOrder.status }, now))
      .map((line) => line.id)
  );
  lines.sort((a, b) => Number(overdueIds.has(b.id)) - Number(overdueIds.has(a.id)));

  return (
    <AppLayout>
      <div className="mb-6">
        <h2 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <PackageOpen size={24} className="text-blue-600" />
          Hàng order về kho
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Thu mua đã xác nhận hàng về. Thiết bị: nhập S/N để vào kho. Vật tư: xác nhận số lượng thực nhận.
          Sai số lượng/model thì bấm &quot;Báo sai lệch&quot; để thu mua sửa phiếu.
        </p>
        <p className="mt-1 text-sm font-semibold text-slate-600">
          Hạn nhập: {PURCHASE_ENTRY_DUE_DAYS} ngày kể từ khi hàng về. Quá hạn mà chưa nhập xong thì các trang
          khác bị khoá cho tới khi nhập xong.
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="p-4 text-left">Phiếu</th>
              <th className="p-4 text-left">Hàng</th>
              <th className="p-4 text-left">Kho nhận</th>
              <th className="p-4 text-left">Đã nhập</th>
              <th className="p-4 text-left">Hàng về / Hạn nhập</th>
              <th className="p-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              // Sai lệch tính theo TỪNG DÒNG — dòng khác cùng phiếu vẫn nhập được.
              const waitingFix = Boolean(line.issueNote);
              return (
                <tr
                  key={line.id}
                  className={`border-t align-top ${
                    overdueIds.has(line.id) ? "border-rose-100 bg-rose-50/60" : "border-slate-100 hover:bg-blue-50/40"
                  }`}
                >
                  <td className="p-4">
                    <p className="font-bold text-slate-900">{line.purchaseOrder.orderNo}</p>
                    {line.purchaseOrder.vendorName && (
                      <p className="text-xs text-slate-400">NCC: {line.purchaseOrder.vendorName}</p>
                    )}
                  </td>
                  <td className="p-4">
                    <p className="font-semibold text-slate-900">{line.itemLabel}</p>
                    <p className="text-xs text-slate-400">{PURCHASE_ITEM_TYPE_LABEL[line.itemType]}</p>
                    {line.note && <p className="text-xs text-slate-500">{line.note}</p>}
                  </td>
                  <td className="p-4 text-slate-600">{line.warehouseLabel}</td>
                  <td className="p-4">
                    <span className="font-bold text-slate-800">
                      {line.doneQty}/{line.quantity}
                    </span>{" "}
                    <span className="text-xs text-slate-400">{line.unit ?? ""}</span>
                  </td>
                  <td className="p-4 text-slate-600">
                    {line.purchaseOrder.receivedAt ? (
                      <LocalDateTime value={line.purchaseOrder.receivedAt} mode="date" />
                    ) : (
                      "-"
                    )}
                    {line.purchaseOrder.receivedBy && (
                      <p className="text-xs text-slate-400">{line.purchaseOrder.receivedBy}</p>
                    )}
                    {line.entryDueAt && !waitingFix && (
                      <p
                        className={`mt-1 inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${
                          overdueIds.has(line.id) ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {overdueIds.has(line.id) ? "Quá hạn — " : "Hạn: "}
                        <LocalDateTime value={line.entryDueAt} mode="datetime" />
                      </p>
                    )}
                  </td>
                  <td className="p-4 text-right">
                    {waitingFix ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                        <TriangleAlert size={14} />
                        Chờ thu mua sửa
                      </span>
                    ) : (
                      <Link
                        href={`/purchase-orders/inbox/${line.id}`}
                        className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700"
                      >
                        {line.itemType === "ASSET" ? `Nhập S/N (còn ${remainingQty(line)})` : "Xác nhận nhập"}
                        <ArrowRight size={15} />
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
            {lines.length === 0 && (
              <tr>
                <td colSpan={6} className="p-10 text-center text-sm text-slate-500">
                  Không có hàng order nào đang chờ kho bạn nhập.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppLayout>
  );
}
