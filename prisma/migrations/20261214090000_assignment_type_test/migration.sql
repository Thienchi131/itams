-- AlterEnum: thêm loại cấp phát "Cấp test" (TEST) — cấp thiết bị để nhân viên
-- dùng thử/kiểm tra; không có hạn cảnh báo (giống PERMANENT/ADDITIONAL), tách
-- riêng để thống kê.
ALTER TYPE "AssignmentType" ADD VALUE 'TEST';
