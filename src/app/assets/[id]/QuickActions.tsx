"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

// Thao tác nhanh trên trang chi tiết thiết bị: hàng nút gọn, bấm nút nào thì
// mở form/nút thực hiện của thao tác đó ngay bên dưới (form vẫn là các
// component cũ — server action, kiểm quyền không đổi).
export type QuickActionTone = "mint" | "sky" | "violet" | "amber" | "slate" | "rose";

export type QuickAction = {
  key: string;
  title: string;
  desc: string;
  icon: React.ReactNode;
  tone: QuickActionTone;
  content: React.ReactNode;
};

const TONE: Record<QuickActionTone, { chip: string; on: string; panel: string }> = {
  mint: { chip: "bg-emerald-50 text-emerald-700 hover:bg-emerald-100", on: "ring-emerald-300", panel: "bg-emerald-50/60 ring-emerald-100" },
  sky: { chip: "bg-sky-50 text-sky-700 hover:bg-sky-100", on: "ring-sky-300", panel: "bg-sky-50/60 ring-sky-100" },
  violet: { chip: "bg-violet-50 text-violet-700 hover:bg-violet-100", on: "ring-violet-300", panel: "bg-violet-50/60 ring-violet-100" },
  amber: { chip: "bg-amber-50 text-amber-700 hover:bg-amber-100", on: "ring-amber-300", panel: "bg-amber-50/60 ring-amber-100" },
  slate: { chip: "bg-slate-100 text-slate-700 hover:bg-slate-200", on: "ring-slate-300", panel: "bg-slate-50 ring-slate-200" },
  rose: { chip: "bg-rose-50 text-rose-700 hover:bg-rose-100", on: "ring-rose-300", panel: "bg-rose-50/60 ring-rose-100" },
};

export default function QuickActions({ actions }: { actions: QuickAction[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const current = actions.find((a) => a.key === open) ?? null;

  if (actions.length === 0) {
    return <p className="text-sm text-slate-500">Không có thao tác phù hợp với trạng thái hiện tại.</p>;
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => {
          const t = TONE[a.tone];
          const active = a.key === open;
          return (
            <button
              key={a.key}
              type="button"
              title={a.desc}
              aria-expanded={active}
              onClick={() => setOpen(active ? null : a.key)}
              className={`inline-flex min-h-11 items-center gap-2.5 rounded-2xl py-1.5 pr-3.5 pl-1.5 text-sm font-bold ${t.chip} ${
                active ? `ring-2 ${t.on}` : ""
              }`}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white shadow-sm [&_svg]:h-4 [&_svg]:w-4">
                {a.icon}
              </span>
              {a.title}
              <ChevronDown size={15} className={`opacity-60 transition-transform ${active ? "rotate-180" : ""}`} />
            </button>
          );
        })}
      </div>

      {current && (
        <div key={current.key} className={`ui-rise mt-3 rounded-2xl p-4 ring-1 ${TONE[current.tone].panel}`}>
          <p className="text-sm font-bold text-slate-900">{current.title}</p>
          <p className="text-xs text-slate-500">{current.desc}</p>
          <div className="[&>form]:mt-3">{current.content}</div>
        </div>
      )}
    </div>
  );
}
