import Link from "next/link";

// Thẻ nhắc việc ở đầu mọi trang (thay cho các dải banner cũ trải ngang).
// Mỗi loại việc 1 màu riêng; icon có vòng sáng phập phồng nhẹ để không bị
// bỏ qua (tắt khi máy bật "giảm chuyển động" — xem .ui-pulse).
export const ALERT_TONE = {
  rose: { pulse: "rgb(244 63 94 / .18)", card: "bg-rose-50 ring-rose-100", icon: "bg-rose-500", title: "text-rose-900", desc: "text-rose-700", btn: "bg-rose-600 hover:bg-rose-700" },
  violet: { pulse: "rgb(139 92 246 / .18)", card: "bg-violet-50 ring-violet-100", icon: "bg-violet-500", title: "text-violet-900", desc: "text-violet-700", btn: "bg-violet-600 hover:bg-violet-700" },
  amber: { pulse: "rgb(245 158 11 / .2)", card: "bg-amber-50 ring-amber-100", icon: "bg-amber-500", title: "text-amber-900", desc: "text-amber-800", btn: "bg-amber-600 hover:bg-amber-700" },
  teal: { pulse: "rgb(20 184 166 / .2)", card: "bg-teal-50 ring-teal-100", icon: "bg-teal-600", title: "text-teal-900", desc: "text-teal-700", btn: "bg-teal-700 hover:bg-teal-800" },
} as const;

export type AlertTone = keyof typeof ALERT_TONE;

export default function AlertCard({
  tone,
  icon,
  title,
  desc,
  href,
  cta,
}: {
  tone: AlertTone;
  icon: React.ReactNode;
  title: React.ReactNode;
  desc?: React.ReactNode;
  href?: string;
  cta?: string;
}) {
  const t = ALERT_TONE[tone];
  return (
    <div role="status" className={`ui-rise flex items-center gap-3 rounded-2xl px-3.5 py-3 ring-1 ring-inset ${t.card}`}>
      <span
        className={`ui-pulse flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${t.icon}`}
        style={{ "--ui-pulse": t.pulse } as React.CSSProperties}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-bold leading-snug ${t.title}`}>{title}</p>
        {desc && <p className={`mt-0.5 text-[13px] leading-snug ${t.desc}`}>{desc}</p>}
      </div>
      {href && cta && (
        <Link
          href={href}
          className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl px-3.5 text-[13px] font-bold text-white ${t.btn}`}
        >
          {cta}
          <span aria-hidden="true">→</span>
        </Link>
      )}
    </div>
  );
}
