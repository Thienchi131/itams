import { loginAction } from "./actions";
import ClearLoginRemindersFlag from "./ClearLoginRemindersFlag";
import PasswordInput from "./PasswordInput";
import ForgotPasswordLink from "./ForgotPasswordLink";
import GoogleLoginButton from "./GoogleLoginButton";
import SubmitButton from "../components/SubmitButton";
import {
  ShieldCheck,
  Mail,
  User,
  Lock,
  Globe,
  ChevronDown,
  CheckCircle2,
} from "lucide-react";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string }>;
}) {
  const { error, reset } = await searchParams;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#e6faf5] via-[#eef0ff] to-[#fdf0f7] p-6">
      <ClearLoginRemindersFlag />
      <div className="ui-rise flex w-full max-w-5xl overflow-hidden rounded-[32px] bg-white shadow-[0_2px_6px_rgb(30_41_59/.04),0_40px_90px_-30px_rgb(30_41_59/.25)]">
        {/* Cột trái — giới thiệu, chỉ để trang trí, không có logic. Nền là
            ảnh bầu trời thật; khối chữ đặt trong thẻ kính mờ (frosted glass)
            màu trắng + chữ màu xanh navy đậm để luôn đọc rõ, bất kể vùng
            trời phía sau sáng hay có mây trắng. */}
        {/* Cột trái — giới thiệu, chỉ để trang trí. Giao diện mới: nền pastel
            + 2 đốm màu trôi chậm (tắt khi máy bật giảm chuyển động). */}
        <div className="relative hidden w-[44%] flex-col gap-6 overflow-hidden bg-gradient-to-br from-[#ecfdf7] via-[#eef2ff] to-[#f5f0ff] p-10 md:flex">
          <span aria-hidden="true" className="ui-float absolute -right-16 -top-16 h-56 w-56 rounded-full bg-emerald-200/60" />
          <span aria-hidden="true" className="ui-float absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-violet-200/50 [animation-delay:-3s]" />

          <div className="relative flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 to-indigo-400 text-white">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h1 className="text-xl font-extrabold leading-tight tracking-tight text-slate-900">itams</h1>
              <p className="text-[13px] text-slate-600">IT Asset Management System</p>
            </div>
          </div>

          <div className="relative">
            <p className="text-2xl font-extrabold leading-snug tracking-tight text-slate-900">
              Quản lý tài sản IT,
              <br />
              nhẹ nhàng mỗi ngày
            </p>
            <p className="mt-2 max-w-[320px] text-[15px] leading-relaxed text-slate-600">
              Do team IT cùng phát triển, đề cao sự minh bạch và hiệu quả.
            </p>
          </div>

          <div className="relative flex flex-1 items-center justify-center rounded-3xl bg-white/55">
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh
                trong public/, không cần qua pipeline tối ưu ảnh của Next. */}
            <img src="/mascot-ver2.png" alt="ITAMS mascot" width={300} height={200} className="object-contain drop-shadow-xl" />
          </div>

          <div className="relative flex items-center gap-3 rounded-2xl bg-white/75 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <ShieldCheck size={20} />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Bảo mật &amp; an toàn</p>
              <p className="mt-0.5 text-[13px] text-slate-600">Mật khẩu mã hoá, xác thực 2 lớp và khoá bảo mật.</p>
            </div>
          </div>
        </div>

        {/* Cột phải — form đăng nhập thật. */}
        <form
          action={loginAction}
          className="relative w-full p-8 sm:p-12 md:w-[56%]"
        >
          <div className="absolute right-6 top-6 flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500">
            <Globe size={14} />
            VI
            <ChevronDown size={12} />
          </div>

          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Chào mừng trở lại
          </h2>
          <p className="mt-2 text-[15px] text-slate-500">
            Đăng nhập để tiếp tục quản lý tài sản IT
          </p>

          {reset === "success" && (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
              <CheckCircle2 size={16} />
              Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.
            </p>
          )}

          {error === "rate_limited" && (
            <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
              Bạn đã thử sai quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.
            </p>
          )}

          {error && error !== "rate_limited" && (
            <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
              Sai username hoặc password
            </p>
          )}

          <div className="mt-6">
            <label className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700">
              <Mail size={16} />
              Email
            </label>

            <div className="relative">
              <User
                size={16}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                name="email"
                type="email"
                required
                placeholder="Nhập email của bạn"
                className="w-full rounded-2xl border-[1.5px] border-slate-200 py-3.5 pl-11 pr-4 text-[15px] text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
              />
            </div>
          </div>

          <div className="mt-4">
            <PasswordInput />
          </div>

          <div className="mt-4 flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                name="remember"
                className="h-4 w-4 rounded accent-blue-600"
              />
              Ghi nhớ đăng nhập
            </label>

            <ForgotPasswordLink />
          </div>

          <SubmitButton
            pendingText="Đang đăng nhập..."
            icon={<ShieldCheck size={18} />}
            className="mt-6 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 px-4 text-base font-bold text-white transition hover:brightness-110"
          >
            Đăng nhập
          </SubmitButton>

          <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200" />
            hoặc
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <GoogleLoginButton />

          <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-slate-400">
            <Lock size={12} />
            Hệ thống chỉ dành cho nhân viên được cấp quyền
          </p>

          <p className="mt-2 text-center text-xs text-slate-400">
            © {new Date().getFullYear()} ITAMS. All rights reserved.
          </p>
        </form>
      </div>
    </div>
  );
}
