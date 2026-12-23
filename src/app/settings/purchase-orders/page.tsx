import AppLayout from "../../components/AppLayout";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, CircleSlash, ShoppingCart } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN } from "@/modules/auth/permissions";
import ConfirmActionButton from "@/app/components/ConfirmActionButton";
import { setPurchaseOrderEnabledAction } from "./actions";

const SUCCESS_MESSAGES: Record<string, string> = {
  enabled: "Đã BẬT tính năng Order hàng cho Thu mua + IT.",
  disabled: "Đã TẮT tính năng Order hàng (chỉ Admin còn thấy).",
};

export default async function PurchaseOrderSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string }>;
}) {
  await requireRole([ROLE_ADMIN]);
  const { success } = await searchParams;

  const config = await prisma.purchaseOrderSettings.findUnique({ where: { id: 1 } });
  const enabled = config?.enabled ?? false;
  const purchasingCount = await prisma.user.count({ where: { role: { name: "Purchasing" } } });

  return (
    <AppLayout>
      <Link
        href="/settings"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft size={16} />
        Quay lại Cài đặt
      </Link>

      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-900">Order hàng (thu mua)</h2>
        <p className="mt-1 text-sm text-slate-500">
          Thu mua lên phiếu order → bấm Đã nhận hàng → IT kho nhận nhập S/N / xác nhận vật tư.
          Khi TẮT: chỉ Admin thấy menu để thử. Khi BẬT: tài khoản role Purchasing thấy menu
          &quot;Order hàng&quot;, IT thấy menu &quot;Hàng order về kho&quot;.
        </p>
      </div>

      {success && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          <CheckCircle2 size={16} className="shrink-0" />
          {SUCCESS_MESSAGES[success] ?? "Thành công."}
        </div>
      )}

      <div className="rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
          {enabled ? (
            <ShoppingCart size={16} className="text-emerald-600" />
          ) : (
            <CircleSlash size={16} className="text-slate-400" />
          )}
          Trạng thái
        </h3>

        <p className="mb-2 text-sm text-slate-600">
          Hiện đang{" "}
          <span className={enabled ? "font-bold text-emerald-600" : "font-bold text-slate-500"}>
            {enabled ? "BẬT" : "TẮT"}
          </span>
          {config?.updatedBy && (
            <span className="text-slate-400"> — cập nhật lần cuối bởi {config.updatedBy}</span>
          )}
        </p>
        <p className="mb-4 text-sm text-slate-500">
          Đang có <b>{purchasingCount}</b> tài khoản role Purchasing (đổi role ở Quản lý tài khoản).
        </p>

        {enabled ? (
          <form action={setPurchaseOrderEnabledAction}>
            <input type="hidden" name="enabled" value="false" />
            <ConfirmActionButton
              label="Tắt Order hàng"
              confirmTitle="Tắt tính năng Order hàng?"
              confirmMessage="Thu mua và IT sẽ không thấy menu Order nữa (dữ liệu phiếu vẫn giữ nguyên). Admin vẫn thấy."
              confirmLabel="Tắt"
              color="rose"
              icon={<CircleSlash size={15} />}
            />
          </form>
        ) : (
          <form action={setPurchaseOrderEnabledAction}>
            <input type="hidden" name="enabled" value="true" />
            <ConfirmActionButton
              label="Bật Order hàng"
              confirmTitle="Bật tính năng Order hàng?"
              confirmMessage="Tài khoản Purchasing sẽ thấy menu Order hàng, IT thấy menu Hàng order về kho (kèm nhắc việc)."
              confirmLabel="Bật"
              color="blue"
              icon={<ShoppingCart size={15} />}
            />
          </form>
        )}
      </div>
    </AppLayout>
  );
}
