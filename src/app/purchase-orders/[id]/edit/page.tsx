import AppLayout from "../../../components/AppLayout";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { canCreateModel } from "@/modules/auth/permissions";
import {
  getModelOptions,
  getPurchaseCatalog,
  getPurchaseOrderDetail,
  getScopedWarehouses,
  requirePurchaseAccess,
} from "@/modules/purchase/purchase-order.service";
import { canEditPurchaseOrder } from "@/modules/purchase/purchase-order.helpers";
import PurchaseOrderForm from "../../PurchaseOrderForm";

export default async function EditPurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();

  const order = await getPurchaseOrderDetail(orderId);
  if (!order) notFound();
  if (!canEditPurchaseOrder(order.status)) redirect(`/purchase-orders/${order.id}`);

  const [scopedWarehouses, catalog, modelOptions] = await Promise.all([
    getScopedWarehouses(currentUser.regionWarehouseIds),
    getPurchaseCatalog(currentUser.regionWarehouseIds),
    getModelOptions(),
  ]);

  return (
    <AppLayout>
      <Link
        href={`/purchase-orders/${order.id}`}
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft size={16} />
        Quay lại phiếu {order.orderNo}
      </Link>
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-900">Sửa phiếu {order.orderNo}</h2>
        <p className="mt-1 text-sm text-slate-500">
          Dòng kho đã nhập một phần chỉ sửa được số lượng (không nhỏ hơn số đã nhập), giá, ghi chú.
        </p>
      </div>
      <PurchaseOrderForm
        order={{
          id: order.id,
          vendorName: order.vendorName ?? "",
          currency: order.currency ?? "",
          expectedDate: order.expectedDate ? order.expectedDate.toISOString().slice(0, 10) : "",
          note: order.note ?? "",
          // Dòng đã huỷ giữ nguyên trên phiếu, không sửa ở đây.
          lines: order.lines.filter((line) => line.cancelledQty === 0).map((line) => ({
            id: line.id,
            itemType: line.itemType,
            modelId: line.modelId,
            label: line.itemLabel,
            unit: line.unit ?? "",
            warehouseId: line.warehouseId,
            quantity: String(line.quantity),
            unitPrice: line.unitPrice !== null ? line.unitPrice.toString() : "",
            warrantyMonths: line.warrantyMonths !== null ? String(line.warrantyMonths) : "0",
            note: line.note ?? "",
            doneQty: line.doneQty,
            issueNote: line.issueNote,
            issueReportedBy: line.issueReportedBy,
          })),
        }}
        models={catalog.models}
        supplies={catalog.supplies}
        warehouses={scopedWarehouses}
        canAddModel={canCreateModel(currentUser.role.name)}
        modelOptions={modelOptions}
      />
    </AppLayout>
  );
}
