-- Đề xuất sửa thông tin thiết bị (IT gửi, Admin duyệt) + ảnh bằng chứng.

-- CreateEnum
CREATE TYPE "AssetChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "AssetChangeRequest" (
    "id" SERIAL NOT NULL,
    "assetId" INTEGER NOT NULL,
    "status" "AssetChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "changes" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "requestedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,

    CONSTRAINT "AssetChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetChangeRequestPhoto" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetChangeRequestPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssetChangeRequest_assetId_status_idx" ON "AssetChangeRequest"("assetId", "status");

-- CreateIndex
CREATE INDEX "AssetChangeRequest_status_createdAt_idx" ON "AssetChangeRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AssetChangeRequestPhoto_requestId_idx" ON "AssetChangeRequestPhoto"("requestId");

-- AddForeignKey
ALTER TABLE "AssetChangeRequest" ADD CONSTRAINT "AssetChangeRequest_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetChangeRequestPhoto" ADD CONSTRAINT "AssetChangeRequestPhoto_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AssetChangeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
