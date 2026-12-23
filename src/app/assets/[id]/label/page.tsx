import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireLogin } from "@/modules/auth/auth.service";
import LabelSheet from "./LabelSheet";

// Trang in tem dán lên thiết bị (mở từ nút "In tem" ở trang chi tiết). Không
// dùng AppLayout: chỉ có tem + thanh chọn khổ giấy, bấm In là ra máy in tem.
export default async function AssetLabelPage({ params }: { params: Promise<{ id: string }> }) {
  const currentUser = await requireLogin();
  const { id } = await params;
  const assetId = Number(id);
  if (!Number.isInteger(assetId) || assetId <= 0) notFound();
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: {
      id: true,
      assetTag: true,
      serialNumber: true,
      warehouseId: true,
      model: { select: { brand: true, modelName: true } },
      warehouse: { select: { code: true } },
    },
  });
  if (!asset) notFound();
  if (
    currentUser.regionWarehouseIds &&
    (asset.warehouseId === null || !currentUser.regionWarehouseIds.includes(asset.warehouseId))
  ) {
    notFound();
  }

  return (
    <LabelSheet
      assetId={asset.id}
      assetTag={asset.assetTag}
      serialNumber={asset.serialNumber}
      modelLabel={`${asset.model.brand} ${asset.model.modelName}`}
      warehouseCode={asset.warehouse?.code ?? ""}
    />
  );
}
