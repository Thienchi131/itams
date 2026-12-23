import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  ChevronRight,
  ClipboardCheck,
  ImageIcon,
  Monitor,
  PackageOpen,
  PackagePlus,
  ScanLine,
  Sparkles,
  Truck,
  Wrench,
} from "lucide-react";
import AppLayout from "./components/AppLayout";
import HeroClouds from "./components/HeroClouds";
import NotificationBell from "./components/NotificationBell";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_IT } from "@/modules/auth/permissions";
import { getHandoverPhotoReminderData } from "@/modules/asset/handover-photo.service";
import { getAssetsInRepair, getPendingIncomingTransfers } from "@/modules/asset/asset.service";
import { countPendingInboxLines, isPurchaseOrderEnabled } from "@/modules/purchase/purchase-order.service";

// Trang chủ của IT: "Việc cần làm" hôm nay — gom mọi việc đang chờ thành 1
// danh sách, bấm là tới đúng trang xử lý. Tổng quan tồn kho chuyển sang
// /overview (menu Hôm nay › Tổng quan).
const TASK_TONE = {
  rose: { card: "bg-rose-50 ring-rose-100 hover:bg-rose-100/70", icon: "bg-rose-500", title: "text-rose-900", meta: "text-rose-700", arrow: "text-rose-400", count: "bg-rose-500" },
  amber: { card: "bg-amber-50 ring-amber-100 hover:bg-amber-100/70", icon: "bg-amber-500", title: "text-amber-900", meta: "text-amber-800", arrow: "text-amber-500", count: "bg-amber-500" },
  violet: { card: "bg-violet-50 ring-violet-100 hover:bg-violet-100/70", icon: "bg-violet-500", title: "text-violet-900", meta: "text-violet-700", arrow: "text-violet-400", count: "bg-violet-500" },
  sky: { card: "bg-sky-50 ring-sky-100 hover:bg-sky-100/70", icon: "bg-sky-500", title: "text-sky-900", meta: "text-sky-700", arrow: "text-sky-400", count: "bg-sky-500" },
} as const;

type Task = {
  href: string;
  tone: keyof typeof TASK_TONE;
  icon: React.ReactNode;
  title: string;
  meta: string;
  count: number;
};

export default async function TodayDashboard() {
  const currentUser = await requireRole([ROLE_IT]);
  const scope = currentUser.regionWarehouseIds;
  const purchaseOn = await isPurchaseOrderEnabled();

  const [handoverReminder, incomingTransfers, repairList, inboxCount] = await Promise.all([
    getHandoverPhotoReminderData(currentUser.fullName, scope),
    getPendingIncomingTransfers(scope),
    getAssetsInRepair(scope),
    purchaseOn ? countPendingInboxLines(scope) : Promise.resolve(0),
  ]);
  const repairFollowUp = repairList.filter((asset) => asset.needsFollowUp).length;

  const tasks: Task[] = [];
  if (inboxCount > 0)
    tasks.push({
      href: "/purchase-orders/inbox",
      tone: "rose",
      icon: <PackageOpen size={20} />,
      title: "Nhập S/N cho hàng order đã về kho",
      meta: "Quá 2 ngày chưa nhập sẽ khoá các trang khác",
      count: inboxCount,
    });
  if (handoverReminder.overdueEmployeeCount > 0)
    tasks.push({
      href: "/assets/handover-photos",
      tone: "amber",
      icon: <ImageIcon size={20} />,
      title: "Bổ sung ảnh bàn giao",
      meta: `${handoverReminder.overdueEmployeeCount} nhân viên đã nhận máy quá 7 ngày chưa có ảnh`,
      count: handoverReminder.overdueEmployeeCount,
    });
  if (incomingTransfers.length > 0)
    tasks.push({
      href: "/assets/transfers",
      tone: "violet",
      icon: <Truck size={20} />,
      title: "Xác nhận thiết bị chuyển đến kho bạn",
      meta: "Bấm Xác nhận khi đã nhận đủ máy",
      count: incomingTransfers.length,
    });
  if (repairFollowUp > 0)
    tasks.push({
      href: "/assets/warranty",
      tone: "sky",
      icon: <Wrench size={20} />,
      title: "Cập nhật thiết bị sửa chữa quá hạn",
      meta: "Gia hạn, sửa xong hoặc không sửa được",
      count: repairFollowUp,
    });

  const shortcuts = [
    { href: "/scan", label: "Quét mã", desc: "Tìm máy bằng camera", icon: <ScanLine size={20} />, tone: "bg-teal-50 text-teal-700" },
    { href: "/assets/stock-in", label: "Nhập kho", desc: "Phiếu nhập thiết bị", icon: <PackagePlus size={20} />, tone: "bg-emerald-50 text-emerald-700" },
    { href: "/assets", label: "Thiết bị", desc: "Tìm, bàn giao, thu hồi", icon: <Monitor size={20} />, tone: "bg-sky-50 text-sky-700" },
    { href: "/inventory", label: "Kiểm kê", desc: "Đợt kiểm kê được giao", icon: <ClipboardCheck size={20} />, tone: "bg-violet-50 text-violet-700" },
  ];

  const hour = new Date().getHours();
  const greeting = hour < 11 ? "Chào buổi sáng" : hour < 14 ? "Chào buổi trưa" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";

  const hero = (
    <section className="ui-rise relative flex flex-col items-start gap-5 rounded-3xl bg-gradient-to-r from-[#e6faf5] via-[#eef0ff] to-[#fdf0f7] p-5 sm:flex-row sm:items-center sm:px-6 sm:py-6">
      <HeroClouds />
      <div className="relative z-10 -my-4 hidden h-[120px] w-[120px] shrink-0 sm:block" aria-hidden>
        <span className="ui-hover-shadow absolute bottom-1 left-1/2 h-3 w-16 -translate-x-1/2 rounded-full bg-slate-400/25 blur-[3px]" />
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh trong public/ */}
        <img
          src="/mascot-chicken-lg.png"
          alt="ITAMS mascot"
          width={120}
          height={120}
          className="ui-hover relative h-[120px] w-[120px] object-contain drop-shadow-[0_10px_14px_rgb(15_118_110/0.18)]"
        />
      </div>
      <div className="relative z-10 min-w-0 flex-1">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">
          {greeting}, {currentUser.fullName}!
        </h1>
        <p className="mt-1 text-[15px] text-slate-600">
          {tasks.length > 0
            ? `Hôm nay có ${tasks.length} việc cần bạn xử lý — làm xong việc nào, việc đó tự biến mất.`
            : "Không có việc nào đang chờ. Tuyệt vời!"}
        </p>
      </div>
      <div className="relative z-10 flex items-center gap-3">
        <NotificationBell />
      </div>
    </section>
  );

  return (
    <AppLayout hideTopbar hideAlerts hero={hero}>
      <div className="mx-auto max-w-[1400px] space-y-4">
        <section className="ui-rise rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100 [animation-delay:60ms]">
          <h2 className="mb-3 text-base font-bold text-slate-900">Việc cần làm</h2>
          {tasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl bg-gradient-to-br from-emerald-50 via-sky-50/60 to-violet-50 px-4 py-10 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh trong public/ */}
              <img src="/mascot-chicken-sm.png" alt="" className="ui-hover h-24 w-24 object-contain" />
              <p className="mt-3 flex items-center gap-1.5 text-base font-bold text-slate-800">
                <Sparkles size={16} className="text-amber-500" />
                Hết việc rồi!
              </p>
              <p className="mt-1 text-sm text-slate-500">Hàng về, ảnh bàn giao, luân chuyển, sửa chữa đều đã xong.</p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {tasks.map((task) => {
                const t = TASK_TONE[task.tone];
                return (
                  <Link
                    key={task.href}
                    href={task.href}
                    className={`ui-lift flex items-center gap-3 rounded-2xl p-4 ring-1 ring-inset ${t.card}`}
                  >
                    <span className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white ${t.icon}`}>
                      {task.icon}
                      <span className="absolute -top-1.5 -right-1.5 min-w-6 rounded-full bg-white px-1.5 text-center text-xs leading-6 font-extrabold text-slate-900 shadow">
                        {task.count > 99 ? "99+" : task.count}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[15px] font-bold ${t.title}`}>{task.title}</span>
                      <span className={`block text-xs ${t.meta}`}>{task.meta}</span>
                    </span>
                    <ChevronRight size={18} className={`shrink-0 ${t.arrow}`} />
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {shortcuts.map((s, i) => (
            <Link
              key={s.href}
              href={s.href}
              className="ui-rise ui-lift flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"
              style={{ animationDelay: `${120 + i * 50}ms` }}
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${s.tone}`}>{s.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-slate-900">{s.label}</span>
                <span className="block truncate text-xs text-slate-500">{s.desc}</span>
              </span>
            </Link>
          ))}
        </section>

        <Link
          href="/overview"
          className="ui-rise ui-lift flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100 [animation-delay:340ms]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
            <BarChart3 size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-900">Tổng quan tồn kho</span>
            <span className="block text-xs text-slate-500">Số máy sẵn cấp theo từng dòng, phân bổ theo kho, máy mới nhập</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-slate-400" />
        </Link>
      </div>
    </AppLayout>
  );
}
