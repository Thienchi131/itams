import AppLayout from "../../components/AppLayout";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { canCreateModel } from "@/modules/auth/permissions";
import {
  getModelOptions,
  getPurchaseCatalog,
  getScopedWarehouses,
  requirePurchaseAccess,
} from "@/modules/purchase/purchase-order.service";
import PurchaseOrderForm from "../PurchaseOrderForm";

export default async function NewPurchaseOrderPage() {
  const currentUser = await requirePurchaseAccess("purchaseOrders");
  const [warehouses, catalog, modelOptions] = await Promise.all([
    getScopedWarehouses(currentUser.regionWarehouseIds),
    getPurchaseCatalog(currentUser.regionWarehouseIds),
    getModelOptions(),
  ]);

  return (
    <AppLayout>
      <Link
        href="/purchase-orders"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft size={16} />
        Quay lại Order hàng
      </Link>
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-900">Tạo phiếu order</h2>
        <p className="mt-1 text-sm text-slate-500">
          Gõ tên sản phẩm để xem tồn hiện tại ở từng kho trước khi đặt. Phiếu tạo ra ở trạng thái Nháp.
        </p>
      </div>
      <PurchaseOrderForm
        order={null}
        models={catalog.models}
        supplies={catalog.supplies}
        warehouses={warehouses}
        canAddModel={canCreateModel(currentUser.role.name)}
        modelOptions={modelOptions}
      />
    </AppLayout>
  );
}
