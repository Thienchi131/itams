import AppLayout from "../../components/AppLayout";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ban, CheckCircle2, Pencil, ReceiptText, Send, Trash2, TriangleAlert } from "lucide-react";
import ReceiveOrderButton from "../ReceiveOrderButton";
import ReasonConfirmButton from "../ReasonConfirmButton";
import ConfirmActionButton from "@/app/components/ConfirmActionButton";
import LocalDateTime from "@/app/components/LocalDateTime";
import {
  getPurchaseOrderAssets,
  getPurchaseOrderDetail,
  requirePurchaseAccess,
} from "@/modules/purchase/purchase-order.service";
import StatusBadge from "@/app/components/StatusBadge";
import {
  canCancelPurchaseOrder,
  canEditPurchaseOrder,
  formatMoney,
  PURCHASE_ITEM_TYPE_LABEL,
  PURCHASE_STATUS_LABEL,
  PURCHASE_STATUS_STYLE,
  remainingQty,
} from "@/modules/purchase/purchase-order.helpers";
import {
  cancelPurchaseLineAction,
  cancelPurchaseOrderAction,
  deleteDraftPurchaseOrderAction,
  placePurchaseOrderAction,
  resubmitPurchaseLineAction,
  resubmitPurchaseOrderAction,
} from "../actions";

// Chi tiết phiếu order — Admin + Purchasing (CÓ giá).
export default async function PurchaseOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await requirePurchaseAccess("purchaseOrders");
  const { id } = await params;
  const { error } = await searchParams;
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();

  const order = await getPurchaseOrderDetail(orderId);
  if (!order) notFound();
  const assets = await getPurchaseOrderAssets(order.id);

  // Tóm tắt thiết bị của phiếu theo tình trạng hiện tại.
  const assetSummary = [
    { label: "Trong kho", count: assets.filter((a) => a.status === "IN_STOCK").length, style: "bg-emerald-100 text-emerald-700" },
    { label: "Đang sử dụng", count: assets.filter((a) => a.status === "ASSIGNED").length, style: "bg-sky-100 text-sky-700" },
    { label: "Đang luân chuyển", count: assets.filter((a) => a.status === "IN_TRANSIT").length, style: "bg-violet-100 text-violet-700" },
    { label: "Bảo trì", count: assets.filter((a) => a.status === "REPAIR").length, style: "bg-orange-100 text-orange-700" },
    { label: "Thanh lý", count: assets.filter((a) => a.status === "RETIRED").length, style: "bg-slate-200 text-slate-700" },
    { label: "Mất", count: assets.filter((a) => a.status === "LOST").length, style: "bg-red-100 text-red-700" },
  ].filter((item) => item.count > 0);

  const total = order.lines.reduce((sum, line) => sum + line.quantity * Number(line.unitPrice ?? 0), 0);
  const hasIssue = order.lines.some((line) => line.issueNote);

  const timeline: { label: string; at: Date | null; by: string | null }[] = [
    { label: "Tạo phiếu", at: order.createdAt, by: order.createdBy },
    { label: "Đặt hàng", at: order.orderedAt, by: order.orderedBy },
    { label: "Đã nhận hàng", at: order.receivedAt, by: order.receivedBy },
    { label: "Hoàn tất", at: order.completedAt, by: null },
    { label: "Huỷ", at: order.cancelledAt, by: order.cancelledBy },
  ].filter((item) => item.at);

  return (
    <AppLayout>
      <Link
        href="/purchase-orders"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft size={16} />
        Quay lại Order hàng
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Phiếu {order.orderNo}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${PURCHASE_STATUS_STYLE[order.status]}`}>
              {PURCHASE_STATUS_LABEL[order.status]}
            </span>
            {order.vendorName && <span>NCC: <b className="text-slate-700">{order.vendorName}</b></span>}
            {order.expectedDate && (
              <span>
                Dự kiến về: <LocalDateTime value={order.expectedDate} mode="date" />
              </span>
            )}
          </div>
          {order.note && <p className="mt-2 text-sm text-slate-600">Ghi chú: {order.note}</p>}
          {order.status === "CANCELLED" && order.cancelReason && (
            <p className="mt-1 text-sm font-semibold text-rose-600">Lý do huỷ: {order.cancelReason}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditPurchaseOrder(order.status) && (
            <Link
              href={`/purchase-orders/${order.id}/edit`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Pencil size={15} />
              Sửa phiếu
            </Link>
          )}
          {order.status === "DRAFT" && (
            <form action={placePurchaseOrderAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <ConfirmActionButton
                label="Đặt hàng"
                confirmTitle="Chuyển phiếu sang Đã đặt hàng?"
                confirmMessage="Xác nhận đã gửi đơn cho nhà cung cấp. Vẫn sửa được phiếu cho tới khi hàng về."
                confirmLabel="Đặt hàng"
                icon={<Send size={15} />}
              />
            </form>
          )}
          {order.status === "ORDERED" && <ReceiveOrderButton orderId={order.id} orderNo={order.orderNo} />}
          {order.status === "NEEDS_FIX" && (
            <form action={resubmitPurchaseOrderAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <ConfirmActionButton
                label="Gửi lại tất cả dòng"
                confirmTitle="Đã sửa xong mọi dòng sai lệch?"
                confirmMessage="Mọi dòng kho báo sai lệch sẽ được gửi lại cho kho; ghi chú sai lệch được xoá. Muốn gửi từng dòng thì dùng nút ở từng dòng bên dưới."
                confirmLabel="Gửi lại"
                icon={<Send size={15} />}
              />
            </form>
          )}
          {canCancelPurchaseOrder(order.status) && order.status !== "DRAFT" && (
            <ReasonConfirmButton
              action={cancelPurchaseOrderAction}
              hidden={{ orderId: order.id }}
              label="Huỷ phiếu"
              title={`Huỷ phiếu ${order.orderNo}?`}
              message="Phiếu chuyển sang Đã huỷ, không thể khôi phục."
              confirmLabel="Huỷ phiếu"
              icon={<Ban size={15} />}
              reasonPlaceholder="VD: FC không duyệt, NCC hết hàng, đặt trùng..."
            />
          )}
          {order.status === "DRAFT" && (
            <form action={deleteDraftPurchaseOrderAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <ConfirmActionButton
                label="Xoá nháp"
                confirmTitle="Xoá phiếu nháp này?"
                confirmMessage="Phiếu nháp bị xoá hẳn."
                confirmLabel="Xoá"
                color="rose"
                icon={<Trash2 size={15} />}
              />
            </form>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <TriangleAlert size={16} className="shrink-0" />
          {error}
        </div>
      )}

      {order.status === "NEEDS_FIX" && hasIssue && (
        <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          Kho đã báo sai lệch ở các dòng tô vàng bên dưới — các dòng khác kho vẫn nhập bình thường. Sửa phiếu cho
          đúng thực tế rồi bấm &quot;Gửi lại dòng này&quot; ở từng dòng.
        </div>
      )}

      <div className="overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="p-4 text-left">Loại</th>
              <th className="p-4 text-left">Hàng</th>
              <th className="p-4 text-left">Kho nhận</th>
              <th className="p-4 text-right">SL</th>
              <th className="p-4 text-right">Đơn giá</th>
              <th className="p-4 text-right">Thành tiền</th>
              <th className="p-4 text-left">Kho đã nhập</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => {
              const done = line.quantity - remainingQty(line);
              // Dòng có huỷ -> tô đỏ; huỷ hết (SL còn 0) -> gạch tên. Dòng kho báo
              // sai lệch (chưa xử lý) -> tô vàng để phân biệt.
              const cancelled = line.cancelledQty > 0;
              const fullyCancelled = cancelled && line.quantity === 0;
              return (
                <tr
                  key={line.id}
                  className={`border-t align-top ${
                    cancelled
                      ? "border-rose-100 bg-rose-50"
                      : line.issueNote
                        ? "border-amber-100 bg-amber-50/70"
                        : "border-slate-100"
                  }`}
                >
                  <td className="p-4 text-slate-600">{PURCHASE_ITEM_TYPE_LABEL[line.itemType]}</td>
                  <td className="p-4">
                    <p className={`font-semibold ${fullyCancelled ? "text-rose-700 line-through" : "text-slate-900"}`}>
                      {line.itemLabel}
                      {line.itemType === "ASSET" && line.modelId === null && (
                        <span className="ml-2 text-xs font-bold text-rose-600">(model đã bị xoá/gộp)</span>
                      )}
                    </p>
                    {line.itemType === "ASSET" && line.warrantyMonths !== null && (
                      <p className="text-xs text-slate-400">
                        Bảo hành {line.warrantyMonths > 0 ? `${line.warrantyMonths} tháng` : "không"}
                      </p>
                    )}
                    {line.note && <p className="text-xs text-slate-500">{line.note}</p>}
                    {line.cancelledQty > 0 && (
                      <p className="mt-1 inline-block rounded-lg bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                        Đã huỷ {line.cancelledQty} {line.unit ?? ""}
                        {line.cancelledBy ? ` — ${line.cancelledBy}` : ""}
                        {line.cancelReason ? ` · Lý do: ${line.cancelReason}` : ""}
                      </p>
                    )}
                    {(order.status === "RECEIVED" || order.status === "NEEDS_FIX") && remainingQty(line) > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-start gap-2">
                        {line.issueNote && (
                          <p className="w-full text-xs font-semibold text-amber-800">
                            Kho báo: {line.issueNote}
                            {line.issueReportedBy ? ` — ${line.issueReportedBy}` : ""}
                          </p>
                        )}
                        {line.issueNote && (
                          <form action={resubmitPurchaseLineAction}>
                            <input type="hidden" name="orderId" value={order.id} />
                            <input type="hidden" name="lineId" value={line.id} />
                            <ConfirmActionButton
                              label="Gửi lại dòng này"
                              confirmTitle={`Gửi lại "${line.itemLabel}" cho kho?`}
                              confirmMessage="Xác nhận đã sửa đúng dòng này. Kho sẽ nhập tiếp dòng này; ghi chú sai lệch được xoá."
                              confirmLabel="Gửi lại"
                              icon={<Send size={14} />}
                            />
                          </form>
                        )}
                        <ReasonConfirmButton
                          action={cancelPurchaseLineAction}
                          hidden={{ orderId: order.id, lineId: line.id }}
                          label="Huỷ dòng"
                          title={`Huỷ ${remainingQty(line)} ${line.unit ?? "sp"} chưa nhập của "${line.itemLabel}"?`}
                          message={`Phần chưa nhập bị huỷ, kho không cần nhập nữa và không tính tiền.${
                            line.doneQty > 0 ? ` Giữ nguyên ${line.doneQty} đã nhập.` : ""
                          } Cần hàng thay thế (NCC đổi mã) thì bấm "Sửa phiếu" thêm dòng mới TRƯỚC rồi mới huỷ dòng này.`}
                          confirmLabel="Huỷ dòng"
                          icon={<Ban size={14} />}
                        />
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-slate-600">{line.warehouseLabel}</td>
                  <td className="p-4 text-right font-semibold">
                    {line.quantity} {line.unit ?? ""}
                    {cancelled && (
                      <p className="text-xs font-semibold text-rose-600">huỷ {line.cancelledQty}</p>
                    )}
                  </td>
                  <td className="p-4 text-right">{formatMoney(line.unitPrice?.toString())}</td>
                  <td className="p-4 text-right font-semibold text-slate-900">
                    {formatMoney(line.quantity * Number(line.unitPrice ?? 0))}
                  </td>
                  <td className="p-4">
                    {fullyCancelled ? (
                      <span className="font-bold text-rose-600">Đã huỷ</span>
                    ) : (
                      <span
                        className={`font-bold ${done >= line.quantity ? "text-emerald-600" : done > 0 ? "text-amber-600" : "text-slate-400"}`}
                      >
                        {done}/{line.quantity}
                      </span>
                    )}
                    {line.stockInSlips.length > 0 && (
                      <p className="mt-1 text-xs text-slate-400">
                        {line.stockInSlips.map((slip) => slip.slipNo).join(", ")}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50">
              <td colSpan={5} className="p-4 text-right font-bold text-slate-600">
                Tổng tiền
              </td>
              <td className="p-4 text-right text-base font-extrabold text-slate-900">
                {formatMoney(total)} <span className="text-xs font-semibold text-slate-400">{order.currency ?? ""}</span>
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {assets.length > 0 && (
        <section className="mt-6 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
            <h3 className="text-sm font-bold text-slate-800">
              Thiết bị của phiếu ({assets.length}) — đang ở đâu
            </h3>
            <div className="flex flex-wrap gap-2">
              {assetSummary.map((item) => (
                <span key={item.label} className={`rounded-full px-2.5 py-1 text-xs font-bold ${item.style}`}>
                  {item.label}: {item.count}
                </span>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="whitespace-nowrap bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Serial / Asset tag</th>
                  <th className="px-4 py-3 text-left">Model</th>
                  <th className="px-4 py-3 text-left">Tình trạng</th>
                  <th className="px-4 py-3 text-left">Đang ở</th>
                  <th className="px-4 py-3 text-left">Nhập kho</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((asset) => (
                  <tr key={asset.id} className="border-t border-slate-100 align-top hover:bg-blue-50/40">
                    <td className="px-4 py-3">
                      <Link href={`/assets/${asset.id}`} className="font-bold text-blue-600 hover:underline">
                        {asset.serialNumber}
                      </Link>
                      <p className="text-xs text-slate-400">{asset.assetTag}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {asset.model.brand} {asset.model.modelName}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={asset.status} size="xs" />
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {asset.status === "ASSIGNED" && asset.currentEmployee ? (
                        <>
                          <Link
                            href={`/employees/${asset.currentEmployee.id}`}
                            className="font-semibold text-slate-900 hover:underline"
                          >
                            {asset.currentEmployee.fullName}
                          </Link>
                          <p className="text-xs text-slate-400">
                            {asset.currentEmployee.employeeCode}
                            {asset.warehouse ? ` · kho ${asset.warehouse.code}` : ""}
                          </p>
                        </>
                      ) : asset.warehouse ? (
                        <>
                          Kho {asset.warehouse.code} - {asset.warehouse.name}
                        </>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      <LocalDateTime value={asset.stockedInAt} mode="date" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {order.bills.length > 0 && (
        <section className="mt-6 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-5 shadow-sm">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
            <ReceiptText size={16} className="text-blue-600" />
            Ảnh bill / hoá đơn ({order.bills.length})
          </h3>
          <div className="flex flex-wrap gap-3">
            {order.bills.map((bill) => (
              <a
                key={bill.id}
                href={`/purchase-bills/${bill.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block h-28 w-28 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400"
                title={`${bill.uploadedBy ?? ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư qua route có kiểm quyền */}
                <img src={`/purchase-bills/${bill.id}`} alt={`Bill ${bill.id}`} className="h-full w-full object-cover" />
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
          <CheckCircle2 size={16} className="text-blue-600" />
          Lịch sử phiếu
        </h3>
        <ul className="space-y-1.5 text-sm text-slate-600">
          {timeline.map((item) => (
            <li key={item.label}>
              <b className="text-slate-800">{item.label}</b> — <LocalDateTime value={item.at!} mode="datetime" />
              {item.by ? ` · ${item.by}` : ""}
            </li>
          ))}
        </ul>
      </section>
    </AppLayout>
  );
}
