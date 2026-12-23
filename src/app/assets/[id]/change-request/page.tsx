import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import AppLayout from "@/app/components/AppLayout";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN, ROLE_IT } from "@/modules/auth/permissions";
import ChangeRequestForm from "./ChangeRequestForm";

// IT đề xuất sửa thông tin thiết bị (gõ sai S/N, model, cấu hình...) — Admin
// duyệt ở /change-requests. Admin muốn sửa thì dùng thẳng trang Chỉnh sửa.
export default async function ChangeRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_IT]);
  const { id } = await params;
  const assetId = Number(id);
  if (!Number.isInteger(assetId) || assetId <= 0) notFound();
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: { model: true, accessories: { select: { name: true } } },
  });
  if (!asset) notFound();
  if (
    currentUser.regionWarehouseIds &&
    (asset.warehouseId === null || !currentUser.regionWarehouseIds.includes(asset.warehouseId))
  ) {
    notFound();
  }
  const pending = await prisma.assetChangeRequest.findFirst({
    where: { assetId: asset.id, status: "PENDING" },
    select: { id: true },
  });
  if (pending) redirect(`/assets/${asset.id}`);

  const models = await prisma.assetModel.findMany({
    include: { category: true },
    orderBy: [{ brand: "asc" }, { modelName: "asc" }],
  });

  return (
    <AppLayout>
      <div className="mx-auto max-w-4xl space-y-5">
        <Link href={`/assets/${asset.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-800">
          <ArrowLeft size={16} />
          Quay lại thiết bị
        </Link>
        <div className="rounded-3xl bg-gradient-to-br from-amber-50 via-orange-50/60 to-pink-50 p-5 ring-1 ring-white">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Đề xuất sửa thông tin</h1>
          <p className="mt-1 text-sm text-slate-600">
            {asset.serialNumber} · {asset.assetTag} · {asset.model.brand} {asset.model.modelName}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Thông tin chưa đổi cho tới khi Admin duyệt. Bắt buộc đính kèm ảnh để Admin đối chiếu.
          </p>
        </div>
        <ChangeRequestForm
          assetId={asset.id}
          models={models}
          current={{
            assetTag: asset.assetTag,
            serialNumber: asset.serialNumber,
            modelId: asset.modelId,
            color: asset.color ?? "",
            condition: asset.condition ?? "",
            actualCpu: asset.actualCpu ?? "",
            actualRam: asset.actualRam ?? "",
            actualStorage: asset.actualStorage ?? "",
            actualScreen: asset.actualScreen ?? "",
            actualGpu: asset.actualGpu ?? "",
            note: asset.note ?? "",
            hasAdapter: asset.accessories.some((a) => a.name === "Adapter"),
            hasCable: asset.accessories.some((a) => a.name === "Cáp sạc"),
          }}
        />
      </div>
    </AppLayout>
  );
}
