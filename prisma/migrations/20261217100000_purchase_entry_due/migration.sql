-- Hạn IT nhập S/N cho từng dòng order (2 ngày từ lúc hàng về). Chỉ thêm cột
-- + điền hạn cho các dòng ĐÃ về sẵn (receivedAt + 2 ngày).

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ADD COLUMN     "entryDueAt" TIMESTAMP(3);

UPDATE "PurchaseOrderLine" AS l
SET "entryDueAt" = o."receivedAt" + INTERVAL '2 days'
FROM "PurchaseOrder" AS o
WHERE l."purchaseOrderId" = o."id" AND o."receivedAt" IS NOT NULL;
