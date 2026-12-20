"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

// Nút + hộp xác nhận CÓ Ô LÝ DO BẮT BUỘC (huỷ phiếu / huỷ dòng order). Lý do
// gửi lên field "reason"; server kiểm lại (≥5 ký tự). Dùng portal + luôn
// xuống dòng để không vỡ khi đặt trong ô bảng.
export default function ReasonConfirmButton({
  action,
  hidden,
  label,
  title,
  message,
  confirmLabel,
  icon,
  reasonPlaceholder = "VD: NCC đổi mã, hết hàng, đặt nhầm...",
}: {
  action: (formData: FormData) => void | Promise<void>;
  hidden: Record<string, string | number>;
  label: string;
  title: string;
  message: string;
  confirmLabel: string;
  icon?: React.ReactNode;
  reasonPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const tooShort = reason.trim().length < 5;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-rose-200 px-3 py-2 font-semibold text-rose-600 transition hover:bg-rose-50"
      >
        {icon}
        {label}
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center whitespace-normal bg-black/40 px-4 text-left backdrop-blur-sm">
            <form action={action} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
              {Object.entries(hidden).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <h3 className="text-lg font-bold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>

              <label className="mt-4 block">
                <span className="mb-1.5 block text-xs font-bold text-slate-500">
                  Lý do huỷ <span className="text-rose-500">*</span>
                </span>
                <textarea
                  name="reason"
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  autoFocus
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={reasonPlaceholder}
                  className="input-style"
                />
              </label>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Đóng
                </button>
                <ConfirmSubmit disabled={tooShort} label={confirmLabel} />
              </div>
            </form>
          </div>,
          document.body
        )}
    </>
  );
}

function ConfirmSubmit({ disabled, label }: { disabled: boolean; label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
    >
      {pending && <Loader2 size={15} className="animate-spin" />}
      {pending ? "Đang xử lý..." : label}
    </button>
  );
}
