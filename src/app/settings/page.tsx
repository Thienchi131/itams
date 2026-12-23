import AppLayout from "../components/AppLayout";
import Link from "next/link";
import {
  Database,
  Warehouse,
  Wrench,
  MapPin,
  PackageCheck,
  ShieldCheck,
  UploadCloud,
  KeyRound,
  ClipboardList,
  Activity,
  Tags,
  ShoppingCart,
  LogIn,
} from "lucide-react";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN } from "@/modules/auth/permissions";
import { prisma } from "@/lib/prisma";
import { isPurchaseOrderEnabled } from "@/modules/purchase/purchase-order.service";
import { listBackups } from "@/modules/backup/backup.service";
import { getSystemHealth } from "@/modules/system/system-health.service";
import LocalDateTime from "../components/LocalDateTime";
import FeatureSwitch from "./FeatureSwitch";
import { setImportEnabledAction } from "./import/actions";
import { setPurchaseOrderEnabledAction } from "./purchase-orders/actions";

// Cả trang chỉ dành cho Admin — trước đây IT cũng vào được nhưng hầu hết
// card bên trong đã bị khoá riêng cho Admin rồi (Kho, Khu vực, Phiếu nhập
// kho, Whitelist IP), nay chặn thẳng từ đầu cho gọn, khớp với menu sidebar
// (xem MENU_ACCESS.settings trong permissions.ts).

function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 3600 * 1000);
}

async function latestBackup() {
  try {
    return (await listBackups())[0] ?? null;
  } catch {
    // Thư mục backup chưa có (VD máy dev) — coi như chưa có bản nào.
    return null;
  }
}

function safeHealth() {
  try {
    return getSystemHealth();
  } catch {
    return null;
  }
}

export default async function SettingsPage() {
  await requireRole([ROLE_ADMIN]);

  const since = hoursAgo(24);
  const [
    warehouseCount,
    regionCount,
    repairCount,
    importSettings,
    purchaseEnabled,
    whitelistConfig,
    whitelistCount,
    backup,
    lastPull,
    failedLogins,
    failedIps,
  ] = await Promise.all([
    prisma.warehouse.count(),
    prisma.region.count(),
    prisma.asset.count({ where: { status: "REPAIR" } }),
    prisma.importSettings.findUnique({ where: { id: 1 } }),
    isPurchaseOrderEnabled(),
    prisma.ipWhitelistConfig.findUnique({ where: { id: 1 } }),
    prisma.ipWhitelistEntry.count(),
    latestBackup(),
    prisma.backupPullLog.findFirst({ orderBy: { createdAt: "desc" } }),
    prisma.loginAttempt.count({ where: { success: false, createdAt: { gte: since } } }),
    prisma.loginAttempt.groupBy({ by: ["ip"], where: { success: false, createdAt: { gte: since } } }),
  ]);
  const importEnabled = importSettings?.enabled ?? true;
  const whitelistEnabled = whitelistConfig?.enabled ?? false;
  const health = safeHealth();
  const cpuPercent = health ? Math.min(100, Math.round((health.loadAvg1 / Math.max(1, health.cpuCores)) * 100)) : 0;

  return (
    <AppLayout>
      <div className="mx-auto max-w-[1400px] space-y-6">
        <div className="ui-rise">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Cài đặt</h1>
          <p className="mt-1 text-[15px] text-slate-500">Cấu hình hệ thống IT Asset Management · chỉ Admin</p>
        </div>

        {/* 3 ô xem nhanh tình trạng hệ thống */}
        <section className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Link href="/settings/backup" className="ui-rise ui-lift flex items-center gap-3.5 rounded-[22px] bg-emerald-50 p-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-emerald-700">
              <Database size={20} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-bold text-emerald-700">Backup gần nhất</span>
              {backup ? (
                <span className="block text-[15px] font-bold text-slate-900">
                  <LocalDateTime value={backup.createdAt} /> · {backup.encrypted ? "đã mã hoá" : "chưa mã hoá"}
                </span>
              ) : (
                <span className="block text-[15px] font-bold text-slate-900">Chưa có bản backup nào</span>
              )}
              <span className="block truncate text-[13px] text-emerald-800">
                {lastPull ? (
                  <>
                    {lastPull.source} kéo về {lastPull.status === "success" ? "✓" : "lỗi"} · <LocalDateTime value={lastPull.createdAt} />
                  </>
                ) : (
                  "Chưa có máy backup ngoài nào báo cáo"
                )}
              </span>
            </span>
          </Link>

          <Link href="/settings/system-health" className="ui-rise ui-lift flex flex-col gap-2.5 rounded-[22px] bg-indigo-50 p-4 [animation-delay:60ms]">
            <span className="truncate text-[13px] font-bold text-indigo-700">
              Sức khoẻ VPS{health ? ` · ${health.hostname}` : ""}
            </span>
            {health ? (
              <span className="grid grid-cols-3 gap-3">
                <MiniMeter label="CPU" percent={cpuPercent} color="bg-indigo-400" />
                <MiniMeter label="RAM" percent={Math.round(health.memUsagePercent)} color="bg-violet-400" />
                <MiniMeter label="Ổ đĩa" percent={Math.round(health.diskUsagePercent)} color="bg-pink-300" />
              </span>
            ) : (
              <span className="text-sm text-slate-600">Không đọc được thông số máy chủ</span>
            )}
          </Link>

          <Link href="/settings/login-log" className="ui-rise ui-lift flex items-center gap-3.5 rounded-[22px] bg-rose-50 p-4 [animation-delay:120ms]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-rose-600">
              <LogIn size={20} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-bold text-rose-700">Đăng nhập thất bại 24 giờ</span>
              <span className="block text-[15px] font-bold text-slate-900">
                {failedLogins} lượt · {failedIps.length} IP
              </span>
              <span className="block text-[13px] text-rose-800">Xem nhật ký đăng nhập →</span>
            </span>
          </Link>
        </section>

        <SettingGroup title="Kho & dữ liệu" sub="Nơi chứa và cách dữ liệu vào hệ thống">
          <SettingCard tone="emerald" icon={<Warehouse />} title="Kho" desc="Quản lý warehouse và location" href="/settings/warehouses" chip={`${warehouseCount} kho`} />
          <SettingCard tone="sky" icon={<MapPin />} title="Khu vực" desc="Nhóm nhiều kho để gán phân quyền xem" href="/settings/regions" chip={`${regionCount} khu vực`} />
          <SettingCard tone="amber" icon={<PackageCheck />} title="Phiếu nhập kho" desc="Xem toàn bộ phiếu nhập (tay + Import Excel), xoá phiếu lỗi" href="/settings/stock-in-slips" />
          <SettingCard tone="violet" icon={<Tags />} title="Tag Model" desc="Gắn tag Cấp phát được / Backup cho từng model, hiển thị ở bảng Quản lý tài sản" href="/settings/model-tags" />
        </SettingGroup>

        <SettingGroup title="Tính năng" sub="Bấm công tắc để bật/tắt">
          <SettingCard tone="emerald" icon={<UploadCloud />} title="Import Excel" desc="Bật/tắt tính năng import tài sản từ file Excel" href="/settings/import"
            toggle={
              <FeatureSwitch
                enabled={importEnabled}
                action={setImportEnabledAction}
                featureName="Import Excel"
                onMessage="Sau khi bật, mọi tài khoản Admin/IT sẽ dùng lại được nút Import Excel như bình thường."
                offMessage="Sau khi tắt, nút và trang Import Excel sẽ bị ẩn/khoá với tất cả tài khoản (kể cả Admin/IT) cho tới khi bật lại."
              />
            }
          />
          <SettingCard tone="amber" icon={<ShoppingCart />} title="Order hàng (thu mua)" desc="Thu mua lên phiếu order, IT kho nhập S/N khi hàng về" href="/settings/purchase-orders"
            toggle={
              <FeatureSwitch
                enabled={purchaseEnabled}
                action={setPurchaseOrderEnabledAction}
                featureName="Order hàng"
                onMessage="Thu mua sẽ thấy menu Phiếu order, IT kho thấy Hàng về kho và nhận nhắc việc nhập S/N."
                offMessage="Menu Order hàng sẽ ẩn với Thu mua và IT (chỉ Admin còn thấy). Dữ liệu phiếu cũ vẫn giữ nguyên."
              />
            }
          />
          <SettingCard tone="sky" icon={<Wrench />} title="Theo dõi sửa chữa" desc="Thiết bị đang thu hồi để sửa chữa/bảo hành" href="/assets/warranty" chip={`${repairCount} máy`} chipTone="amber" />
        </SettingGroup>

        <SettingGroup title="Bảo mật & hệ thống" sub="Ai vào được, ai làm gì, máy chủ ra sao">
          <SettingCard
            tone="rose"
            icon={<ShieldCheck />}
            title="Whitelist IP"
            desc="Chỉ cho phép IP trong danh sách truy cập toàn hệ thống"
            href="/settings/ip-whitelist"
            chip={whitelistEnabled ? `Đang bật · ${whitelistCount} IP` : "Đang tắt"}
            chipTone={whitelistEnabled ? "emerald" : "slate"}
          />
          <SettingCard tone="indigo" icon={<KeyRound />} title="Nhật ký đăng nhập" desc="Lịch sử mọi lượt đăng nhập thành công/thất bại" href="/settings/login-log" />
          <SettingCard tone="slate" icon={<ClipboardList />} title="Nhật ký thao tác" desc="Audit log các thao tác nhạy cảm: tài khoản, whitelist IP, gộp/xoá Model..." href="/settings/audit-log" />
          <SettingCard tone="indigo" icon={<Activity />} title="Sức khoẻ VPS" desc="Thông số phần cứng (CPU, RAM, ổ đĩa) và tải thực tế theo thời gian thực" href="/settings/system-health" />
          <SettingCard tone="emerald" icon={<Database />} title="Backup & Restore" desc="Sao lưu và khôi phục toàn bộ database PostgreSQL" href="/settings/backup" />
        </SettingGroup>
      </div>
    </AppLayout>
  );
}

function MiniMeter({ label, percent, color }: { label: string; percent: number; color: string }) {
  return (
    <span className="min-w-0">
      <span className="flex justify-between text-xs text-slate-500">
        <span>{label}</span>
        <strong className="text-slate-900">{percent}%</strong>
      </span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white">
        <span className={`ui-grow block h-full rounded-full ${color}`} style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

function SettingGroup({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-500">{sub}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
    </section>
  );
}

const SETTING_TONE = {
  emerald: "bg-emerald-50 text-emerald-700",
  sky: "bg-sky-50 text-sky-700",
  amber: "bg-amber-50 text-amber-700",
  violet: "bg-violet-50 text-violet-700",
  rose: "bg-rose-50 text-rose-700",
  indigo: "bg-indigo-50 text-indigo-700",
  slate: "bg-slate-100 text-slate-700",
};

function SettingCard({
  icon,
  title,
  desc,
  href,
  tone,
  chip,
  chipTone = "slate",
  toggle,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  href: string;
  tone: keyof typeof SETTING_TONE;
  chip?: string;
  chipTone?: keyof typeof SETTING_TONE;
  // Công tắc bật/tắt tính năng (FeatureSwitch). Có công tắc thì thẻ không
  // bọc cả trong 1 link (không lồng nút trong link) — chỉ tên thẻ là link.
  toggle?: React.ReactNode;
}) {
  if (toggle) {
    return (
      <div className="ui-rise ui-lift flex flex-col gap-3 rounded-[22px] bg-white p-5 shadow-sm">
        <span className="flex items-start justify-between gap-2">
          <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${SETTING_TONE[tone]} [&_svg]:h-5 [&_svg]:w-5`}>
            {icon}
          </span>
          {toggle}
        </span>
        <Link href={href} className="group">
          <span className="block text-base font-bold text-slate-900 group-hover:text-teal-700">{title} →</span>
          <span className="mt-1 block text-[13px] leading-relaxed text-slate-500">{desc}</span>
        </Link>
      </div>
    );
  }
  return (
    <Link href={href} className="ui-rise ui-lift flex flex-col gap-3 rounded-[22px] bg-white p-5 shadow-sm">
      <span className="flex items-start justify-between gap-2">
        <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${SETTING_TONE[tone]} [&_svg]:h-5 [&_svg]:w-5`}>
          {icon}
        </span>
        {chip && (
          <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${SETTING_TONE[chipTone]}`}>{chip}</span>
        )}
      </span>
      <span>
        <span className="block text-base font-bold text-slate-900">{title}</span>
        <span className="mt-1 block text-[13px] leading-relaxed text-slate-500">{desc}</span>
      </span>
    </Link>
  );
}
