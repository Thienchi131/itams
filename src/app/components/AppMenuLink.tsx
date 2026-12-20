"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function AppMenuLink({
  href,
  icon,
  label,
  exclude = [],
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  // Đường dẫn con thuộc mục menu KHÁC (VD /purchase-orders/inbox là mục
  // "Hàng order về kho", không phải "Order hàng") — không tô sáng mục này.
  exclude?: string[];
}) {
  const pathname = usePathname();

  const active =
    href === "/"
      ? pathname === "/"
      : pathname.startsWith(href) && !exclude.some((path) => pathname.startsWith(path));

  return (
    <Link
      href={href}
      onClick={() => {
        // Đóng menu trượt trên màn hình hẹp sau khi chọn (xem AppLayout).
        const toggle = document.getElementById("nav-toggle") as HTMLInputElement | null;
        if (toggle) toggle.checked = false;
      }}
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
        active
          ? "bg-white text-blue-700 shadow-sm"
          : "text-blue-50 hover:bg-white/15 hover:text-white"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}