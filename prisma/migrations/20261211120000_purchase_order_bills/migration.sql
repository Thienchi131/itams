-- Ảnh bill/hoá đơn khi thu mua xác nhận nhận hàng. Chỉ thêm bảng mới.

-- CreateTable
CREATE TABLE "PurchaseOrderBill" (
    "id" SERIAL NOT NULL,
    "purchaseOrderId" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseOrderBill_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PurchaseOrderBill_purchaseOrderId_idx" ON "PurchaseOrderBill"("purchaseOrderId");

-- AddForeignKey
ALTER TABLE "PurchaseOrderBill" ADD CONSTRAINT "PurchaseOrderBill_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
