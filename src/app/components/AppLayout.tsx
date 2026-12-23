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
  PackagePlus,
  Wrench,
  FilePen,
  ListChecks,
} from "lucide-react";

import { requireLogin } from "@/modules/auth/auth.service";
import { canAccessMenu, canEditData, ROLE_ADMIN, ROLE_IT, ROLE_PURCHASING } from "@/modules/auth/permissions";
import { countPendingChangeRequests } from "@/modules/asset/change-request.service";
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
import SidebarNav, { MenuGroup } from "./SidebarNav";
import AppTopbar from "./AppTopbar";
import NotificationBell from "./NotificationBell";
import RejectedTransferBanner from "./RejectedTransferBanner";
import AlertCard from "./AlertCard";
import LoginReminders from "./LoginReminders";

export default async function AppLayout({
  children,
  hideTopbar = false,
  hideAlerts = false,
  hero,
}: {
  children: React.ReactNode;
  // Khối đầu trang (VD lời chào ở Dashboard) — hiện TRÊN các thẻ nhắc việc.
  hero?: React.ReactNode;
  // Dashboard tự vẽ banner riêng có chuông thông báo lồng bên trong, nên
  // không cần hàng topbar mặc định (tránh 1 dải trống phía trên banner).
  hideTopbar?: boolean;
  // Trang "Việc cần làm" của IT đã liệt kê đủ các việc này -> ẩn thẻ nhắc
  // việc chung cho khỏi trùng (dải khoá đỏ khi hàng order quá hạn vẫn hiện).
  hideAlerts?: boolean;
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
  // Số trên menu "Hàng về kho": cả Admin lẫn IT đều thấy (Admin để theo dõi kho
  // nào chậm nhập). Banner + popup nhắc việc vẫn chỉ dành cho IT.
  const purchaseInboxMenuCount = showPurchaseInbox
    ? await countPendingInboxLines(user.regionWarehouseIds)
    : 0;
  const purchaseInboxCount = roleName === ROLE_IT ? purchaseInboxMenuCount : 0;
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
  // Đề xuất sửa thông tin thiết bị chờ Admin duyệt — số trên menu Quản trị.
  const changeRequestCount = roleName === ROLE_ADMIN ? await countPendingChangeRequests() : 0;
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
    <main className="min-h-screen bg-[#f6f7fb] text-slate-900">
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

      {/* Sidebar — giao diện mới: nền trắng, menu chia theo nhóm việc,
          khung chọn trượt (SidebarNav). */}
      <aside className="fixed left-0 top-0 z-40 flex h-screen w-60 -translate-x-full flex-col overflow-hidden border-r border-slate-200/70 bg-white text-slate-700 transition-transform duration-200 peer-checked:translate-x-0 lg:translate-x-0">
        {/* Logo */}
        <div className="flex items-center gap-2 px-4 pb-3 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh
              tĩnh nhỏ trong public/, không cần qua pipeline tối ưu ảnh
              của Next (đỡ phụ thuộc "sharp" lúc chạy trong Docker image). */}
          <img src="/mascot-chicken-sm.png" alt="ITAMS mascot" className="h-9 w-9 shrink-0 object-contain" />
          <div>
            <p className="text-base font-extrabold leading-tight tracking-tight text-slate-900">itams</p>
            <p className="text-xs text-slate-500">IT Asset Management</p>
          </div>
        </div>

        <SidebarNav>
          {canAccessMenu(roleName, "dashboard") && (
            <MenuGroup title="Hôm nay">
              {roleName === ROLE_IT ? (
                <>
                  <AppMenuLink href="/" icon={<ListChecks size={17} />} label="Việc cần làm" />
                  <AppMenuLink href="/overview" icon={<Home size={17} />} label="Tổng quan" />
                </>
              ) : (
                <AppMenuLink href="/" icon={<Home size={17} />} label="Tổng quan" exclude={["/overview"]} />
              )}
            </MenuGroup>
          )}

          {(canAccessMenu(roleName, "assets") || canAccessMenu(roleName, "supplies") || canAccessMenu(roleName, "models")) && (
            <MenuGroup title="Tài sản">
              {canAccessMenu(roleName, "assets") && (
                <AppMenuLink
                  href="/assets"
                  icon={<Monitor size={17} />}
                  label="Thiết bị"
                  exclude={["/assets/stock-in", "/assets/transfers", "/assets/handover-photos"]}
                />
              )}
              {canAccessMenu(roleName, "assets") && (
                <AppMenuLink href="/scan" icon={<ScanLine size={17} />} label="Quét mã" />
              )}
              {canAccessMenu(roleName, "supplies") && (
                <AppMenuLink href="/supplies" icon={<Package size={17} />} label="Vật tư" />
              )}
              {canAccessMenu(roleName, "models") && (
                <AppMenuLink href="/models" icon={<BookOpen size={17} />} label="Model Library" />
              )}
            </MenuGroup>
          )}

          {(canEditData(roleName) || canAccessMenu(roleName, "inventory")) && (
            <MenuGroup title="Nghiệp vụ kho">
              {canEditData(roleName) && (
                <AppMenuLink href="/assets/stock-in" icon={<PackagePlus size={17} />} label="Nhập kho" />
              )}
              {canEditData(roleName) && (
                <AppMenuLink
                  href="/assets/transfers"
                  icon={<Truck size={17} />}
                  label="Luân chuyển"
                  badge={pendingTransfers.length}
                />
              )}
              {canEditData(roleName) && (
                <AppMenuLink
                  href="/assets/handover-photos"
                  icon={<ImageIcon size={17} />}
                  label="Ảnh bàn giao"
                  badge={overdueHandoverPhotoCount}
                />
              )}
              {canAccessMenu(roleName, "inventory") && (
                <AppMenuLink href="/inventory" icon={<ClipboardCheck size={17} />} label="Kiểm kê" />
              )}
            </MenuGroup>
          )}

          {(showPurchaseOrders || showPurchaseInbox) && (
            <MenuGroup title="Thu mua">
              {showPurchaseOrders && (
                <AppMenuLink
                  href="/purchase-orders"
                  icon={<ShoppingCart size={17} />}
                  label="Phiếu order"
                  exclude={["/purchase-orders/inbox"]}
                  badge={purchaseNeedsFixCount}
                />
              )}
              {showPurchaseInbox && (
                <AppMenuLink
                  href="/purchase-orders/inbox"
                  icon={<PackageOpen size={17} />}
                  label="Hàng về kho"
                  badge={purchaseInboxMenuCount}
                />
              )}
            </MenuGroup>
          )}

          {(canAccessMenu(roleName, "employees") || canAccessMenu(roleName, "reports")) && (
            <MenuGroup title="Phân tích">
              {canAccessMenu(roleName, "employees") && (
                <AppMenuLink href="/employees" icon={<Users size={17} />} label="Nhân viên" />
              )}
              {canAccessMenu(roleName, "reports") && (
                <AppMenuLink href="/reports" icon={<FileBarChart size={17} />} label="Báo cáo" />
              )}
            </MenuGroup>
          )}

          {(canAccessMenu(roleName, "users") || canAccessMenu(roleName, "settings")) && (
            <MenuGroup title="Quản trị">
              {roleName === ROLE_ADMIN && (
                <AppMenuLink
                  href="/change-requests"
                  icon={<FilePen size={17} />}
                  label="Đề xuất sửa"
                  badge={changeRequestCount}
                />
              )}
              {canAccessMenu(roleName, "users") && (
                <AppMenuLink href="/users" icon={<ShieldUser size={17} />} label="Tài khoản" />
              )}
              {canAccessMenu(roleName, "settings") && (
                <AppMenuLink href="/settings" icon={<Settings size={17} />} label="Cài đặt" />
              )}
            </MenuGroup>
          )}
        </SidebarNav>

        {/* User Card */}
        <div className="border-t border-slate-100 p-2.5">
          <div className="flex items-center gap-2.5 px-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-100 text-sm font-bold text-orange-800">
              {user.fullName.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900">{user.fullName}</p>
              <p className="truncate text-xs text-slate-500">{user.role.name}</p>
            </div>
            <Link
              href="/change-password"
              title="Đổi mật khẩu"
              aria-label="Đổi mật khẩu"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <KeyRound size={16} />
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 hover:text-rose-700"
              >
                <LogOut size={16} />
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* Content */}
      <section className="min-h-screen lg:ml-60">
        {/* Thanh trên cùng chỉ hiện ở màn hình hẹp — nút mở menu */}
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <label
            htmlFor="nav-toggle"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-700"
          >
            <Menu size={20} />
            <span className="sr-only">Mở menu</span>
          </label>
          <span className="flex-1 text-base font-extrabold tracking-tight text-slate-900">itams</span>
          <Link
            href="/scan"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-teal-700 px-3 text-sm font-bold text-white"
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
        {/* Khoá trang khi hàng order về quá hạn — giữ dải đỏ đậm toàn bề ngang
            vì đây là trạng thái bị chặn, không phải nhắc việc thường. */}
        {purchaseOverdueCount > 0 && (
          <div className="flex flex-wrap items-center gap-3 bg-gradient-to-r from-rose-600 to-rose-500 px-5 py-3 text-white">
            <span className="ui-pulse flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20">
              <TriangleAlert size={18} />
            </span>
            <p className="text-sm">
              <strong>Có {purchaseOverdueCount} dòng hàng order đã về quá 2 ngày chưa nhập S/N.</strong>{" "}
              Các trang khác bị khoá cho tới khi bạn nhập xong (hoặc &quot;Báo sai lệch&quot; nếu hàng thực tế không khớp).
            </p>
          </div>
        )}

        {hero && <div className="px-4 pt-4 sm:px-5">{hero}</div>}

        {/* Nhắc việc: KHÔNG có nút "x" — chỉ tự hết khi đã xử lý xong việc. */}
        {!hideAlerts && (needsFollowUpAssets.length > 0 ||
          pendingTransfers.length > 0 ||
          (purchaseInboxCount > 0 && purchaseOverdueCount === 0) ||
          purchaseNeedsFixCount > 0 ||
          overdueHandoverPhotoCount > 0) && (
          <div className="grid gap-3 px-4 pt-4 sm:px-5 xl:grid-cols-2">
            {needsFollowUpAssets.length > 0 && (
              <AlertCard
                tone="rose"
                icon={<Wrench size={18} />}
                title={`${needsFollowUpAssets.length} thiết bị sửa chữa/bảo hành quá hạn`}
                desc="Cần bạn cập nhật hướng xử lý: gia hạn, sửa xong hoặc không sửa được"
                href="/assets/warranty"
                cta="Cập nhật"
              />
            )}
            {pendingTransfers.length > 0 && (
              <AlertCard
                tone="violet"
                icon={<Truck size={18} />}
                title={`${pendingTransfers.length} thiết bị đang chuyển đến kho bạn`}
                desc="Kiểm tra máy rồi xác nhận nhập kho"
                href="/assets/transfers"
                cta="Xác nhận"
              />
            )}
            {purchaseInboxCount > 0 && purchaseOverdueCount === 0 && (
              <AlertCard
                tone="teal"
                icon={<PackageOpen size={18} />}
                title={`${purchaseInboxCount} dòng hàng order đã về kho bạn`}
                desc="Nhập S/N hoặc xác nhận số lượng — quá 2 ngày sẽ bị khoá trang"
                href="/purchase-orders/inbox"
                cta="Nhập ngay"
              />
            )}
            {purchaseNeedsFixCount > 0 && (
              <AlertCard
                tone="rose"
                icon={<ShoppingCart size={18} />}
                title={`${purchaseNeedsFixCount} phiếu order bị kho báo sai lệch`}
                desc="Kho đã báo lại dòng không khớp — cần bạn sửa phiếu"
                href="/purchase-orders?status=NEEDS_FIX"
                cta="Sửa phiếu"
              />
            )}
            {overdueHandoverPhotoCount > 0 && (
              <AlertCard
                tone="amber"
                icon={<ImageIcon size={18} />}
                title={`${overdueHandoverPhotoCount} nhân viên chưa có ảnh bàn giao`}
                desc={`Đã quá ${HANDOVER_PHOTO_DUE_DAYS} ngày kể từ lúc nhận thiết bị`}
                href="/assets/handover-photos"
                cta="Bổ sung"
              />
            )}
          </div>
        )}

        <RejectedTransferBanner items={rejectedTransfers} />

        {!hideTopbar && <AppTopbar bell={<NotificationBell />} />}

        <div className="ui-page p-4 sm:p-5">{children}</div>
      </section>
    </main>
  );
}