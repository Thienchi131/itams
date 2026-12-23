"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";

// Menu trái: 1 khung teal đậm duy nhất trượt tới mục đang chọn (mục có
// aria-current="page", do AppMenuLink tự đặt). Đổi trang -> khung trượt mượt
// từ mục cũ sang mục mới thay vì đổi màu tức thì. Tắt khi máy bật
// "giảm chuyển động" (xem .ui-pill trong globals.css).
export default function SidebarNav({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('a[aria-current="page"]');
    setPill(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
  }, [pathname]);

  return (
    <nav ref={ref} className="relative flex-1 space-y-3 overflow-y-auto px-3 pb-3">
      <span
        aria-hidden="true"
        className="ui-pill pointer-events-none absolute left-3 right-3 z-0 rounded-xl bg-gradient-to-r from-teal-700 to-teal-600 shadow-[0_6px_16px_-6px_rgb(15_118_110/.55)]"
        style={pill ? { top: pill.top, height: pill.height, opacity: 1 } : { top: 0, height: 0, opacity: 0 }}
      />
      {children}
    </nav>
  );
}

export function MenuGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="px-2 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">{title}</p>
      {children}
    </div>
  );
}
