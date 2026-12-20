-- Huỷ từng dòng order khi hàng đã về (NCC đổi mã...). Chỉ thêm cột.

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledBy" TEXT,
ADD COLUMN     "cancelledQty" INTEGER NOT NULL DEFAULT 0;
