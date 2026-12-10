/**
 * Đưa mọi sequence id về đúng max(id) của bảng — sửa lỗi
 * "Unique constraint failed on the fields: (`id`)" khi tạo bản ghi mới sau
 * khi nạp dữ liệu từ backup (DB local, hoặc nếu bước tự động trong Khôi phục
 * ở Cài đặt > Backup & Restore báo lỗi trong audit log).
 * Không sửa dữ liệu nào, chạy lại nhiều lần an toàn.
 * Xem src/modules/backup/reset-sequences.ts.
 *
 * Cách chạy:
 *   VPS:   docker compose exec app npx tsx prisma/reset-sequences.ts
 *   Local: npx tsx prisma/reset-sequences.ts
 */

import { PrismaClient } from "@prisma/client";
import { RESET_SEQUENCES_SQL } from "../src/modules/backup/reset-sequences";

const prisma = new PrismaClient();

async function main() {
  // RESET_SEQUENCES_SQL là hằng số trong code, không chứa dữ liệu người dùng.
  await prisma.$executeRawUnsafe(RESET_SEQUENCES_SQL);

  const rows = await prisma.$queryRaw<{ sequence: string; last_value: bigint | null }[]>`
    SELECT schemaname || '.' || sequencename AS sequence, last_value
    FROM pg_sequences
    WHERE schemaname = 'public'
    ORDER BY sequencename
  `;

  for (const row of rows) {
    console.log(`${row.sequence.padEnd(50)} ${row.last_value ?? "(chưa dùng)"}`);
  }
  console.log(`Đã đồng bộ ${rows.length} sequence.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
