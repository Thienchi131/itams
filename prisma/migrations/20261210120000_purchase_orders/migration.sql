-- Order hàng thu mua: phiếu order + dòng order (thiết bị/vật tư theo kho),
-- liên kết phiếu nhập kho <- dòng order, công tắc bật/tắt, role Purchasing.
-- CHỈ THÊM MỚI: không sửa/xoá dữ liệu nào đang có.

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'ORDERED', 'RECEIVED', 'NEEDS_FIX', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseItemType" AS ENUM ('ASSET', 'SUPPLY');

-- AlterTable
ALTER TABLE "StockInSlip" ADD COLUMN "purchaseOrderLineId" INTEGER;

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" SERIAL NOT NULL,
    "orderNo" TEXT NOT NULL,
    "vendorName" TEXT,
    "currency" TEXT,
    "expectedDate" TIMESTAMP(3),
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "createdBy" TEXT NOT NULL,
    "orderedAt" TIMESTAMP(3),
    "orderedBy" TEXT,
    "receivedAt" TIMESTAMP(3),
    "receivedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelledBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderLine" (
    "id" SERIAL NOT NULL,
    "purchaseOrderId" INTEGER NOT NULL,
    "itemType" "PurchaseItemType" NOT NULL,
    "modelId" INTEGER,
    "itemLabel" TEXT NOT NULL,
    "unit" TEXT,
    "warehouseId" INTEGER,
    "warehouseLabel" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(14,2),
    "warrantyMonths" INTEGER,
    "doneQty" INTEGER NOT NULL DEFAULT 0,
    "supplyId" INTEGER,
    "note" TEXT,
    "issueNote" TEXT,
    "issueReportedBy" TEXT,
    "issueReportedAt" TIMESTAMP(3),

    CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PurchaseOrderSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockInSlip_purchaseOrderLineId_idx" ON "StockInSlip"("purchaseOrderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_orderNo_key" ON "PurchaseOrder"("orderNo");

-- CreateIndex
CREATE INDEX "PurchaseOrder_status_idx" ON "PurchaseOrder"("status");

-- CreateIndex
CREATE INDEX "PurchaseOrder_createdAt_idx" ON "PurchaseOrder"("createdAt");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_purchaseOrderId_idx" ON "PurchaseOrderLine"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_modelId_idx" ON "PurchaseOrderLine"("modelId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_warehouseId_idx" ON "PurchaseOrderLine"("warehouseId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_supplyId_idx" ON "PurchaseOrderLine"("supplyId");

-- AddForeignKey
ALTER TABLE "StockInSlip" ADD CONSTRAINT "StockInSlip_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "AssetModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "Supply"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Role mới cho bộ phận thu mua (không đổi role nào đang có). Tự tính id =
-- max+1 thay vì dựa vào sequence (sequence có thể lệch sau Restore -> INSERT
-- lỗi -> migration lỗi -> app không khởi động), rồi đồng bộ lại sequence.
INSERT INTO "Role" ("id", "name", "createdAt")
SELECT COALESCE(MAX("id"), 0) + 1, 'Purchasing', CURRENT_TIMESTAMP
FROM "Role"
HAVING NOT EXISTS (SELECT 1 FROM "Role" WHERE "name" = 'Purchasing');

SELECT setval(pg_get_serial_sequence('"Role"', 'id'), GREATEST((SELECT MAX("id") FROM "Role"), 1));
