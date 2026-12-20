-- Lý do huỷ (bắt buộc ở giao diện) cho phiếu order và từng dòng. Chỉ thêm cột.

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "cancelReason" TEXT;

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ADD COLUMN     "cancelReason" TEXT;
