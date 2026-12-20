export const dynamic = "force-dynamic";

import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  Home,
  Monitor,
  BookOpen,
  Package,
  Users,
  ShieldUser,
  Settings,
  LogOut,
  KeyRound,
  FileBarChart,
  TriangleAlert,
  Truck,
  Menu,
  ScanLine,
  ImageIcon,
  ClipboardCheck,
  ShoppingCart,
  PackageOpen,
} from "lucide-react";

import { requireLogin } from "@/modules/auth/auth.service";
import { canAccessMenu, canEditData, ROLE_IT, ROLE_PURCHASING } from "@/modules/auth/permissions";
import {
  canUsePurchaseMenu,
  countNeedsFixOrders,
  countOverdueInboxLines,
  countPendingInboxLines,
  isPurchaseOrderEnabled,
} from "@/modules/purchase/purchase-order.service";
import { getHandoverPhotoReminderData } from "@/modules/asset/handover-photo.service";
import { HANDOVER_PHOTO_DUE_DAYS } from "@/modules/asset/handover-photo.helpers";
import { logoutAction } from "@/app/logout/actions";
import {
  getAssetsInRepair,
  getPendingIncomingTransfers,
  getRecentlyRejectedTransfers,
} from "@/modules/asset/asset.service";

import AppMenuLink from "./AppMenuLink";
import AppTopbar from "./AppTopbar";
import NotificationBell from "./NotificationBell";
import RejectedTransferBanner from "./RejectedTransferBanner";
import LoginReminders from "./LoginReminders";

export default async function AppLayout({
  children,
  hideTopbar = false,
}: {
  children: React.ReactNode;
  // Dashboard tự vẽ banner riêng có chuông thông báo lồng bên trong, nên
  // không cần hàng topbar mặc định (tránh 1 dải trống phía trên banner).
  hideTopbar?: boolean;
}) {
  const user = await requireLogin();
  const roleName = user.role.name;

  // Banner nhắc "bắt buộc" cập nhật hướng xử lý cho thiết bị sửa chữa/bảo
  // hành quá hạn — CHỈ tính cho role IT (theo đúng phạm vi kho họ phụ
  // trách, dùng chung regionWarehouseIds đã tính sẵn ở getCurrentUser(),
  // giống mọi trang lọc-theo-kho khác trong hệ thống), Admin/User không bị
  // làm phiền. Đặt ở AppLayout (chạy trên MỌI trang, không riêng Dashboard)
  // để banner luôn hiện cho tới khi IT bấm vào xử lý — không phải trang nào
  // cũng chặn nổi nếu chỉ đặt ở 1 trang riêng lẻ.
  const needsFollowUpAssets =
    roleName === ROLE_IT
      ? (await getAssetsInRepair(user.regionWarehouseIds)).filter(
          (asset) => asset.needsFollowUp
        )
      : [];

  // Banner "bắt buộc" xác nhận nhập kho cho thiết bị đang chuyển ĐẾN kho
  // mình phụ trách. Trước đây CHẶN hẳn không gọi (trả mảng rỗng) cho tài
  // khoản Admin không giới hạn (regionWarehouseIds=null, quản lý toàn hệ
  // thống), với lý do tránh dội thông báo của mọi kho lẻ cho người chỉ
  // giám sát tổng thể — nhưng thực tế Admin cũng trực tiếp thao tác
  // chuyển/nhận kho (test, hỗ trợ IT...) nên VẪN cần thấy, đúng theo phản
  // hồi thực tế của user. getPendingIncomingTransfers/getRecentlyRejectedTransfers
  // tự xử lý đúng ý nghĩa "null = không giới hạn, thấy hết" (quy ước dùng
  // xuyên suốt hệ thống) nên chỉ cần truyền thẳng regionWarehouseIds, không
  // cần tự chặn ở đây nữa.
  const pendingTransfers = await getPendingIncomingTransfers(
    user.regionWarehouseIds
  );

  // Banner nhắc nhân viên có thiết bị bàn giao đã QUÁ HẠN 7 ngày mà vẫn
  // chưa có ảnh xác nhận — đếm theo NHÂN VIÊN (không theo từng thiết bị),
  // chỉ Admin/IT (người bổ sung được ảnh), theo phạm vi kho. Chỉ nhắc khi đã
  // quá hạn để banner không hiện sau MỌI lượt bàn giao; danh sách đầy đủ ở
  // /assets/handover-photos.
  const handoverPhotoData = canEditData(roleName)
    ? await getHandoverPhotoReminderData(user.fullName, user.regionWarehouseIds)
    : { overdueEmployeeCount: 0, myTotal: 0, myOverdue: 0 };
  const overdueHandoverPhotoCount = handoverPhotoData.overdueEmployeeCount;

  // Banner "to" cho kho NGUỒN khi 1 lượt chuyển đi bị kho đích từ chối —
  // trước đây chỉ có trong chuông thông báo (NotificationBell), user phản
  // hồi thực tế là dễ bỏ sót, cần nổi bật ngang hàng 2 banner ở trên. Cùng
  // lý do như banner luân chuyển phía trên — không chặn Admin không giới
  // hạn nữa, để null tự nghĩa là "thấy hết".
  // Order hàng thu mua — menu theo role + công tắc Cài đặt (TẮT: chỉ Admin).
  const purchaseEnabled = await isPurchaseOrderEnabled();
  const showPurchaseOrders = canUsePurchaseMenu(roleName, "purchaseOrders", purchaseEnabled);
  const showPurchaseInbox = canUsePurchaseMenu(roleName, "purchaseInbox", purchaseEnabled);
  // Nhắc việc: IT = dòng hàng order đã về chờ nhập; Thu mua = phiếu kho báo sai lệch.
  const purchaseInboxCount =
    showPurchaseInbox && roleName === ROLE_IT
      ? await countPendingInboxLines(user.regionWarehouseIds)
      : 0;
  // KHOÁ CỨNG: IT có dòng hàng order quá 2 ngày chưa nhập S/N (kho mình phụ
  // trách) -> mọi trang khác đều bị đưa về trang nhập cho tới khi xong (hoặc
  // báo sai lệch dòng đó). Chỉ chừa các trang /purchase-orders/inbox.
  const purchaseOverdueCount =
    showPurchaseInbox && roleName === ROLE_IT
      ? await countOverdueInboxLines(user.regionWarehouseIds)
      : 0;
  if (purchaseOverdueCount > 0) {
    // Không đọc được đường dẫn (header do middleware.ts gắn) thì KHÔNG chặn —
    // tránh vòng lặp chuyển trang; banner đỏ bên dưới vẫn hiện.
    const pathname = (await headers()).get("x-itams-pathname");
    if (pathname !== null && !pathname.startsWith("/purchase-orders/inbox")) {
      redirect("/purchase-orders/inbox?locked=1");
    }
  }
  const purchaseNeedsFixCount =
    showPurchaseOrders && roleName === ROLE_PURCHASING ? await countNeedsFixOrders() : 0;

  const rejectedTransfers = (
    await getRecentlyRejectedTransfers(
      user.regionWarehouseIds,
      user.lastNotificationReadAt
    )
  ).map((item) => ({
    id: item.id,
    assetId: item.assetId,
    assetTag: item.assetTag,
    rejectingWarehouseLabel: item.rejectingWarehouse
      ? `${item.rejectingWarehouse.code} - ${item.rejectingWarehouse.name}`
      : null,
  }));

  return (
    <main className="min-h-screen bg-[#f4f8fc] text-slate-900">
      <LoginReminders
        handoverTotal={handoverPhotoData.myTotal}
        handoverOverdue={handoverPhotoData.myOverdue}
        transferCount={canEditData(roleName) ? pendingTransfers.length : 0}
        purchaseInboxCount={purchaseInboxCount}
        purchaseNeedsFixCount={purchaseNeedsFixCount}
      />
      {/* Màn hình hẹp (< lg): sidebar ẩn, mở bằng nút menu. Dùng checkbox +
          peer-checked thuần CSS (không cần JS) — AppMenuLink tự bỏ tick khi
          bấm 1 mục để menu đóng sau khi chuyển trang. */}
      <input id="nav-toggle" type="checkbox" className="peer sr-only" aria-label="Mở menu" />
      <label
        htmlFor="nav-toggle"
        aria-hidden="true"
        className="fixed inset-0 z-30 hidden bg-black/40 peer-checked:block lg:!hidden"
      />

      {/* Sidebar */}
      <aside className="fixed left-0 top-0 z-40 h-screen w-64 -translate-x-full overflow-hidden bg-gradient-to-b from-[#5B93F5] via-[#3E74E8] to-[#2C58C9] text-white transition-transform duration-200 peer-checked:translate-x-0 lg:translate-x-0">
        {/* Logo */}
        <div className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh
                  tĩnh nhỏ trong public/, không cần qua pipeline tối ưu ảnh
                  của Next (đỡ phụ thuộc "sharp" lúc chạy trong Docker image). */}
              <img
                src="/mascot-chicken-sm.png"
                alt="ITAMS mascot"
                className="h-full w-full object-contain"
              />
            </div>

            <div>
              <h1 className="text-lg font-bold leading-tight">ITAMS</h1>

              <p className="text-[11px] leading-4 text-blue-100">
                IT Asset Management
                <br />
                System
              </p>
            </div>
          </div>
        </div>

        {/* Menu */}
        <nav className="mt-2 space-y-1 px-3">
          {canAccessMenu(roleName, "dashboard") && (
            <AppMenuLink
              href="/"
              icon={<Home size={18} />}
              label="Dashboard"
            />
          )}

          {canAccessMenu(roleName, "assets") && (
            <AppMenuLink
              href="/assets"
              icon={<Monitor size={18} />}
              label="Quản lý tài sản"
            />
          )}

          {canAccessMenu(roleName, "assets") && (
            <AppMenuLink
              href="/scan"
              icon={<ScanLine size={18} />}
              label="Quét mã thiết bị"
            />
          )}

          {canAccessMenu(roleName, "inventory") && (
            <AppMenuLink
              href="/inventory"
              icon={<ClipboardCheck size={18} />}
              label="Kiểm kê kho"
            />
          )}

          {showPurchaseOrders && (
            <AppMenuLink
              href="/purchase-orders"
              icon={<ShoppingCart size={18} />}
              label="Order hàng"
              exclude={["/purchase-orders/inbox"]}
            />
          )}

          {showPurchaseInbox && (
            <AppMenuLink
              href="/purchase-orders/inbox"
              icon={<PackageOpen size={18} />}
              label="Hàng order về kho"
            />
          )}

          {canAccessMenu(roleName, "models") && (
            <AppMenuLink
              href="/models"
              icon={<BookOpen size={18} />}
              label="Model Library"
            />
          )}

          {canAccessMenu(roleName, "supplies") && (
            <AppMenuLink
              href="/supplies"
              icon={<Package size={18} />}
              label="Vật tư"
            />
          )}

          {canAccessMenu(roleName, "employees") && (
            <AppMenuLink
              href="/employees"
              icon={<Users size={18} />}
              label="Quản lý nhân viên"
            />
          )}

          {canAccessMenu(roleName, "reports") && (
            <AppMenuLink
              href="/reports"
              icon={<FileBarChart size={18} />}
              label="Báo cáo"
            />
          )}

          {canAccessMenu(roleName, "users") && (
            <AppMenuLink
              href="/users"
              icon={<ShieldUser size={18} />}
              label="Quản lý tài khoản"
            />
          )}

          {canAccessMenu(roleName, "settings") && (
            <AppMenuLink
              href="/settings"
              icon={<Settings size={18} />}
              label="Cài đặt"
            />
          )}
        </nav>

        {/* User Card */}
        <div className="absolute bottom-4 left-3 right-3">
          <div className="rounded-2xl border border-white/10 bg-white/10 p-3 backdrop-blur">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-slate-900">
                {user.fullName.charAt(0)}
              </div>

              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{user.fullName}</p>

                <span className="mt-1 inline-flex rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-medium text-white">
                  {user.role.name}
                </span>
              </div>
            </div>

            <Link
              href="/change-password"
              className="mt-3 flex items-center gap-2.5 rounded-xl border border-white/10 px-3 py-2 text-sm font-medium text-blue-100 transition hover:bg-white/10"
            >
              <KeyRound size={16} />
              Đổi mật khẩu
            </Link>

            <form action={logoutAction}>
              <button
                type="submit"
                className="mt-2 flex w-full items-center gap-2.5 rounded-xl border border-white/10 px-3 py-2 text-left text-sm font-medium text-red-300 transition hover:bg-red-500/10"
              >
                <LogOut size={16} />
                Đăng xuất
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* Content */}
      <section className="min-h-screen lg:ml-64">
        {/* Thanh trên cùng chỉ hiện ở màn hình hẹp — nút mở menu */}
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <label
            htmlFor="nav-toggle"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-700"
          >
            <Menu size={20} />
            <span className="sr-only">Mở menu</span>
          </label>
          <span className="flex-1 text-base font-bold text-slate-900">ITAMS</span>
          <Link
            href="/scan"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-sm font-bold text-white"
          >
            <ScanLine size={18} />
            Quét mã
          </Link>
        </div>

        {/* Banner cố định, không tự đóng được — cố tình KHÔNG có nút "x" để
            không thể lỡ bấm ẩn đi rồi quên mất, vẫn thấy ở mọi trang cho tới
            khi thực sự bấm vào xử lý (Gia hạn sửa chữa/Sửa xong/Không sửa
            được), làm mất luôn điều kiện needsFollowUp thì banner mới tự hết.
            Đặt TRÊN topbar (kể cả các trang hideTopbar như Dashboard) để
            không trang nào lọt lưới. */}
        {needsFollowUpAssets.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-6 py-3">
            <div className="flex items-center gap-2.5 text-rose-700">
              <TriangleAlert size={18} className="shrink-0" />
              <p className="text-sm font-semibold">
                Có {needsFollowUpAssets.length} thiết bị sửa chữa/bảo hành quá
                hạn cần bạn cập nhật hướng xử lý.
              </p>
            </div>

            <Link
              href="/assets/warranty"
              className="shrink-0 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-rose-700"
            >
              Cập nhật ngay
            </Link>
          </div>
        )}

        {/* Banner riêng cho lượt luân chuyển kho đang chờ xác nhận — tách
            khỏi banner hướng xử lý ở trên vì áp dụng cho đối tượng khác
            (theo phạm vi kho, không theo role) và trỏ tới trang khác
            (/assets/transfers). Cả 2 banner có thể cùng hiện song song nếu
            tài khoản vừa có thiết bị sửa chữa quá hạn vừa có lượt luân
            chuyển chờ xác nhận — không loại trừ nhau. */}
        {pendingTransfers.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-200 bg-violet-50 px-6 py-3">
            <div className="flex items-center gap-2.5 text-violet-700">
              <Truck size={18} className="shrink-0" />
              <p className="text-sm font-semibold">
                Có {pendingTransfers.length} thiết bị đang chuyển đến kho bạn,
                cần xác nhận nhập kho.
              </p>
            </div>

            <Link
              href="/assets/transfers"
              className="shrink-0 rounded-lg bg-violet-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-violet-700"
            >
              Xác nhận ngay
            </Link>
          </div>
        )}

        {purchaseOverdueCount > 0 && (
          <div className="flex flex-wrap items-center gap-2.5 border-b border-rose-300 bg-rose-600 px-6 py-3 text-white">
            <TriangleAlert size={18} className="shrink-0" />
            <p className="text-sm font-bold">
              Có {purchaseOverdueCount} dòng hàng order đã về quá 2 ngày chưa nhập S/N. Các trang khác bị
              khoá cho tới khi bạn nhập xong (hoặc &quot;Báo sai lệch&quot; nếu hàng thực tế không khớp).
            </p>
          </div>
        )}

        {purchaseInboxCount > 0 && purchaseOverdueCount === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-6 py-3">
            <div className="flex items-center gap-2.5 text-blue-700">
              <PackageOpen size={18} className="shrink-0" />
              <p className="text-sm font-semibold">
                Có {purchaseInboxCount} dòng hàng order đã về kho bạn, chờ nhập S/N / xác nhận số lượng.
              </p>
            </div>
            <Link
              href="/purchase-orders/inbox"
              className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-700"
            >
              Nhập ngay
            </Link>
          </div>
        )}

        {purchaseNeedsFixCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-6 py-3">
            <div className="flex items-center gap-2.5 text-rose-700">
              <ShoppingCart size={18} className="shrink-0" />
              <p className="text-sm font-semibold">
                Có {purchaseNeedsFixCount} phiếu order bị kho báo sai lệch, cần bạn sửa lại.
              </p>
            </div>
            <Link
              href="/purchase-orders?status=NEEDS_FIX"
              className="shrink-0 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-rose-700"
            >
              Sửa ngay
            </Link>
          </div>
        )}

        {overdueHandoverPhotoCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-6 py-3">
            <div className="flex items-center gap-2.5 text-amber-800">
              <ImageIcon size={18} className="shrink-0" />
              <p className="text-sm font-semibold">
                Có {overdueHandoverPhotoCount} nhân viên nhận thiết bị đã quá{" "}
                {HANDOVER_PHOTO_DUE_DAYS} ngày nhưng chưa có ảnh xác nhận bàn giao.
              </p>
            </div>

            <Link
              href="/assets/handover-photos"
              className="shrink-0 rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-amber-700"
            >
              Bổ sung ngay
            </Link>
          </div>
        )}

        {/* Banner "to" cho kho nguồn khi lượt chuyển đi bị từ chối — xem
            RejectedTransferBanner.tsx và getRecentlyRejectedTransfers
            (asset.service.ts). Tự ẩn khi user bấm "Đã xem" (đánh dấu đã đọc
            chuông thông báo), không cần thêm field/migration riêng. */}
        <RejectedTransferBanner items={rejectedTransfers} />

        {!hideTopbar && <AppTopbar bell={<NotificationBell />} />}

        <div className="p-4 sm:p-6">{children}</div>
      </section>
    </main>
  );
}