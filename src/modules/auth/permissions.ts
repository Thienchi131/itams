export const ROLE_ADMIN = "Admin";
export const ROLE_IT = "IT";
export const ROLE_USER = "User";
// Bộ phận thu mua: quyền XEM như User (viewer) + trang Order hàng (lên phiếu,
// xem giá) + được THÊM model mới vào Model Library. Không sửa được tài sản.
export const ROLE_PURCHASING = "Purchasing";

export type MenuKey =
  | "dashboard"
  | "assets"
  | "models"
  | "supplies"
  | "employees"
  | "reports"
  | "inventory"
  | "users"
  | "settings"
  // Order hàng — phía thu mua (lên phiếu, xem giá).
  | "purchaseOrders"
  // Order hàng — phía IT kho (hàng đã về chờ nhập S/N / xác nhận vật tư).
  | "purchaseInbox";

// Admin: toàn bộ menu + toàn bộ thao tác.
// IT: mọi menu trừ Quản lý tài khoản + Cài đặt; dữ liệu bị giới hạn theo kho
//     phụ trách (xem module notification/dashboard/assets/employees để biết
//     chỗ áp dụng warehouseId).
// User (viewer): Dashboard + Quản lý tài sản + Quản lý nhân viên, không
//     tạo/sửa/xoá được gì, cũng bị giới hạn theo kho được gán.
const MENU_ACCESS: Record<MenuKey, string[]> = {
  dashboard: [ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING],
  assets: [ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING],
  // Model Library là dữ liệu gốc dùng chung cho toàn hệ thống (định nghĩa
  // cấu hình model) — mọi role đều XEM được (tham khảo cấu hình khi nhập
  // kho/tra cứu), nhưng chỉ Admin mới có quyền Thêm/Sửa/Xoá/Gộp model (xem
  // gate riêng ở models/page.tsx, models/new, models/[id], models/actions.ts).
  models: [ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING],
  // Viewer (User) xem được Vật tư (giống Assets/Employees) nhưng không
  // nhập/xuất/sửa được — canEditData() vẫn chặn các thao tác ghi ở từng
  // trang/action bên trong (xem supplies/page.tsx, supplies/[id]/page.tsx).
  supplies: [ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING],
  employees: [ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING],
  // Báo cáo Nhập/Xuất theo kỳ — cho cả 3 role xem (kế toán/FC dùng role User
  // để tra cứu, giống lý do /activity mở cho mọi role đã áp dụng trước đó),
  // không có thao tác ghi nào ở trang này nên không cần canEditData().
  reports: [ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING],
  // Kiểm kê kho — chỉ người thao tác kho (Admin/IT) tạo đợt + chụp xác nhận;
  // User (viewer) không tham gia kiểm kê.
  inventory: [ROLE_ADMIN, ROLE_IT],
  users: [ROLE_ADMIN],
  // Cài đặt gồm toàn cấu hình hệ thống nhạy cảm (Kho, Khu vực, Whitelist
  // IP...) — trước đây IT cũng thấy menu này dù hầu hết card bên trong đã bị
  // khoá riêng cho Admin, nay thu hẹp lại: chỉ Admin thấy cả menu.
  settings: [ROLE_ADMIN],
  // Order hàng: còn phụ thuộc công tắc Cài đặt > Order hàng (khi TẮT chỉ Admin
  // thấy) — xem isPurchaseOrderFeatureVisible() ở purchase-order.service.ts.
  purchaseOrders: [ROLE_ADMIN, ROLE_PURCHASING],
  purchaseInbox: [ROLE_ADMIN, ROLE_IT],
};

export function canAccessMenu(roleName: string, menu: MenuKey): boolean {
  return MENU_ACCESS[menu]?.includes(roleName) ?? false;
}

// Có được tạo/sửa/xoá dữ liệu không (Admin + IT). User chỉ xem.
export function canEditData(roleName: string): boolean {
  return roleName === ROLE_ADMIN || roleName === ROLE_IT;
}

// Trang "an toàn" để đá về khi role không có quyền vào 1 trang cụ thể —
// tránh vòng lặp redirect nếu chính trang đó (VD "/") cũng bị chặn.
export function getDefaultRouteForRole(roleName: string): string {
  return canAccessMenu(roleName, "dashboard") ? "/" : "/assets";
}

// Thêm model mới vào Model Library: Admin + Purchasing (thu mua cần tạo model
// cho hàng mới đặt). Sửa/Xoá/Gộp/gắn UPC vẫn CHỈ Admin.
export function canCreateModel(roleName: string): boolean {
  return roleName === ROLE_ADMIN || roleName === ROLE_PURCHASING;
}

// Xem đơn giá/thành tiền trên phiếu Order: Admin + Purchasing. IT KHÔNG xem.
export function canViewPurchasePrice(roleName: string): boolean {
  return roleName === ROLE_ADMIN || roleName === ROLE_PURCHASING;
}
