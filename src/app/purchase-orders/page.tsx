import AppLayout from "../components/AppLayout";
import Link from "next/link";
import { PurchaseOrderStatus } from "@prisma/client";
import { Ban, Eye, Plus, Send, ShoppingCart } from "lucide-react";
import LocalDateTime from "../components/LocalDateTime";
import { getPurchaseOrders, requirePurchaseAccess } from "@/modules/purchase/purchase-order.service";
import { cancelPurchaseOrderAction, placePurchaseOrderAction } from "./actions";
import ConfirmActionButton from "../components/ConfirmActionButton";
import ReceiveOrderButton from "./ReceiveOrderButton";
import ReasonConfirmButton from "./ReasonConfirmButton";
import {
  canCancelPurchaseOrder,
  formatMoney,
  PURCHASE_STATUS_LABEL,
  PURCHASE_STATUS_STYLE,
  remainingQty,
} from "@/modules/purchase/purchase-order.helpers";

const FILTERS: { value: PurchaseOrderStatus | ""; label: string }[] = [
  { value: "", label: "Tất cả" },
  { value: "DRAFT", label: "Nháp" },
  { value: "ORDERED", label: "Đã đặt" },
  { value: "RECEIVED", label: "Chờ kho nhập" },
  { value: "NEEDS_FIX", label: "Cần sửa" },
  { value: "COMPLETED", label: "Hoàn tất" },
  { value: "CANCELLED", label: "Đã huỷ" },
];

// Danh sách phiếu order — Admin + Purchasing (có giá).
export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requirePurchaseAccess("purchaseOrders");
  const { status: statusParam } = await searchParams;
  const status = FILTERS.some((f) => f.value === statusParam && f.value !== "")
    ? (statusParam as PurchaseOrderStatus)
    : undefined;

  const orders = await getPurchaseOrders(status);
  // Bấm Đã nhận hàng / Huỷ ở đây thì quay lại đúng danh sách (giữ bộ lọc).
  const listUrl = status ? `/purchase-orders?status=${status}` : "/purchase-orders";

  return (
    <AppLayout>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <ShoppingCart size={24} className="text-blue-600" />
            Order hàng
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Lên phiếu order thiết bị/vật tư, phân bổ về kho. Bấm &quot;Đã nhận hàng&quot; khi hàng về để IT
            kho nhập S/N.
          </p>
        </div>
        <Link
          href="/purchase-orders/new"
          className="inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:shadow-md"
        >
          <Plus size={18} />
          Tạo phiếu order
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const active = (status ?? "") === f.value;
          return (
            <Link
              key={f.value || "all"}
              href={f.value ? `/purchase-orders?status=${f.value}` : "/purchase-orders"}
              className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                active ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {f.label}
            </Link>
          );
        })}
      </div>

      <div className="overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="whitespace-nowrap bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-3 text-left">Số phiếu</th>
              <th className="px-3 py-3 text-left">Nhà cung cấp</th>
              <th className="px-3 py-3 text-left">Kho nhận</th>
              <th className="px-3 py-3 text-left">Ghi chú phiếu</th>
              <th className="px-3 py-3 text-right">Tổng tiền</th>
              <th className="px-3 py-3 text-left">Trạng thái</th>
              <th className="px-3 py-3 text-left">Tạo</th>
              <th className="px-3 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const total = order.lines.reduce(
                (sum, line) => sum + line.quantity * Number(line.unitPrice ?? 0),
                0
              );
              const qty = order.lines.reduce((sum, line) => sum + line.quantity, 0);
              const done = order.lines.reduce((sum, line) => sum + (line.quantity - remainingQty(line)), 0);
              const warehouses = [...new Set(order.lines.map((line) => line.warehouseLabel.split(" - ")[0]))];
              return (
                <tr key={order.id} className="border-t border-slate-100 hover:bg-blue-50/40">
                  <td className="whitespace-nowrap px-3 py-3 font-bold text-slate-900">{order.orderNo}</td>
                  <td className="px-3 py-3 text-slate-700">{order.vendorName ?? "-"}</td>
                  <td className="px-3 py-3 text-slate-600">{warehouses.join(" · ") || "-"}</td>
                  <td className="max-w-[260px] px-3 py-3 text-slate-600">
                    {order.note ? (
                      <p className="line-clamp-2 break-words" title={order.note}>
                        {order.note}
                      </p>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-slate-900">
                    {formatMoney(total)} <span className="text-xs text-slate-400">{order.currency ?? ""}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${PURCHASE_STATUS_STYLE[order.status]}`}>
                      {PURCHASE_STATUS_LABEL[order.status]}
                    </span>
                    {/* Tiến độ kho nhập (chuyển từ cột cũ sang đây) */}
                    {(order.status === "RECEIVED" || order.status === "NEEDS_FIX" || order.status === "COMPLETED") && (
                      <p className="mt-1 whitespace-nowrap text-xs text-slate-400">
                        Kho đã nhập {done}/{qty}
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                    <LocalDateTime value={order.createdAt} mode="date" />
                    <p className="text-xs text-slate-400">{order.createdBy}</p>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
                      {order.status === "ORDERED" && (
                        <ReceiveOrderButton orderId={order.id} orderNo={order.orderNo} returnTo={listUrl} compact />
                      )}
                      {order.status === "DRAFT" && (
                        <form action={placePurchaseOrderAction}>
                          <input type="hidden" name="orderId" value={order.id} />
                          <input type="hidden" name="returnTo" value={listUrl} />
                          <ConfirmActionButton
                            label="Đặt hàng"
                            confirmTitle={`Đặt hàng phiếu ${order.orderNo}?`}
                            confirmMessage="Xác nhận đã gửi đơn cho nhà cung cấp. Vẫn sửa được phiếu cho tới khi hàng về."
                            confirmLabel="Đặt hàng"
                            icon={<Send size={15} />}
                          />
                        </form>
                      )}
                      {canCancelPurchaseOrder(order.status) && (
                        <ReasonConfirmButton
                          action={cancelPurchaseOrderAction}
                          hidden={{ orderId: order.id, returnTo: listUrl }}
                          label="Huỷ"
                          title={`Huỷ phiếu ${order.orderNo}?`}
                          message="Phiếu chuyển sang Đã huỷ, không thể khôi phục."
                          confirmLabel="Huỷ phiếu"
                          icon={<Ban size={15} />}
                          reasonPlaceholder="VD: FC không duyệt, NCC hết hàng, đặt trùng..."
                        />
                      )}
                      <Link
                        href={`/purchase-orders/${order.id}`}
                        className="inline-flex items-center gap-2 rounded-xl border border-blue-200 px-3 py-2 font-semibold text-blue-600 hover:bg-blue-50"
                      >
                        <Eye size={16} />
                        Xem
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
            {orders.length === 0 && (
              <tr>
                <td colSpan={8} className="p-10 text-center text-sm text-slate-500">
                  Chưa có phiếu order nào.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppLayout>
  );
}
