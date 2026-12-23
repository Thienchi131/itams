import { prisma } from "@/lib/prisma";

export async function getAssetHistories(
  page: number = 1,
  warehouseIds?: number[] | null,
  assetId?: number | null
) {
  const pageSize = 30;
  const skip = (page - 1) * pageSize;

  // Tài khoản bị gán Region chỉ được xem lịch sử thay đổi của thiết bị thuộc
  // 1 trong các kho của Region đó. assetId dùng khi bấm "Xem tất cả" từ
  // trang chi tiết 1 thiết bị cụ thể — lọc chỉ còn lịch sử của đúng thiết bị
  // đó.
  const where = {
    ...(warehouseIds ? { asset: { warehouseId: { in: warehouseIds } } } : {}),
    ...(assetId ? { assetId } : {}),
  };

  const [histories, total] = await Promise.all([
    prisma.assetHistory.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: { createdAt: "desc" },
      include: { asset: true },
    }),
    prisma.assetHistory.count({ where }),
  ]);

  return {
    histories,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    page,
  };
}