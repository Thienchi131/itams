"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function AppMenuLink({
  href,
  icon,
  label,
  exclude = [],
  badge = 0,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  // Đường dẫn con thuộc mục menu KHÁC (VD /purchase-orders/inbox là mục
  // "Hàng order về kho", không phải "Order hàng") — không tô sáng mục này.
  exclude?: string[];
  // Số việc đang chờ (chấm đỏ nhỏ bên phải). 0 = ẩn.
  badge?: number;
}) {
  const pathname = usePathname();

  const active =
    href === "/"
      ? pathname === "/"
      : pathname.startsWith(href) && !exclude.some((path) => pathname.startsWith(path));

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={() => {
        // Đóng menu trượt trên màn hình hẹp sau khi chọn (xem AppLayout).
        const toggle = document.getElementById("nav-toggle") as HTMLInputElement | null;
        if (toggle) toggle.checked = false;
      }}
      // Nền xanh của mục đang chọn KHÔNG nằm ở đây mà là 1 khung trượt chung
      // (SidebarNav) — để khi đổi trang khung trượt mượt từ mục cũ sang mục mới.
      // Có việc chờ (badge > 0) + chưa mở trang đó -> cả dòng nhấp nháy nhẹ nền
      // hồng (ui-blink) để không bị bỏ sót. Đang ở trang đó thì thôi nháy.
      className={`relative z-10 flex min-h-9 items-center gap-2.5 rounded-xl px-2 text-sm ${
        active
          ? "font-bold text-white"
          : badge > 0
            ? "ui-blink font-semibold text-rose-700"
            : "font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
      }`}
    >
      <span
        key={active ? "on" : "off"}
        className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[9px] ${
          active ? "ui-pop bg-white/20 text-white" : badge > 0 ? "text-rose-600" : "text-slate-500"
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge > 0 && (
        <span className="relative flex">
          {!active && <span className="ui-ping absolute inset-0 rounded-full bg-rose-400" aria-hidden />}
          <span
            className={`relative min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold ${
              active ? "bg-white text-teal-800" : "bg-rose-600 text-white"
            }`}
          >
            {badge > 99 ? "99+" : badge}
          </span>
        </span>
      )}
    </Link>
  );
}
