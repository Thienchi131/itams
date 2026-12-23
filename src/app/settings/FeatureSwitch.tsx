"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";

// Công tắc bật/tắt tính năng ngay trên trang Cài đặt. Vẫn hỏi xác nhận trước
// khi đổi (giống nút ở trang cấu hình riêng) để không ai lỡ tay tắt tính năng
// của cả công ty.
export default function FeatureSwitch({
  enabled,
  action,
  featureName,
  onMessage,
  offMessage,
}: {
  enabled: boolean;
  action: (formData: FormData) => Promise<void>;
  featureName: string;
  onMessage: string;
  offMessage: string;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const next = !enabled;

  return (
    <form ref={formRef} action={action}>
      <input type="hidden" name="enabled" value={String(next)} />
      <input type="hidden" name="returnTo" value="/settings" />
      <SwitchButton enabled={enabled} featureName={featureName} onClick={() => setOpen(true)} />

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feature-switch-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
          onClick={() => setOpen(false)}
        >
          <div className="ui-rise w-full max-w-sm rounded-3xl bg-white p-6 shadow-md" onClick={(e) => e.stopPropagation()}>
            <h2 id="feature-switch-title" className="text-lg font-bold text-slate-900">
              {next ? "Bật" : "Tắt"} {featureName}?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{next ? onMessage : offMessage}</p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-11 flex-1 rounded-2xl bg-slate-100 text-sm font-bold text-slate-900 hover:bg-slate-200"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  formRef.current?.requestSubmit();
                }}
                className={`min-h-11 flex-1 rounded-2xl text-sm font-bold text-white ${next ? "bg-teal-700 hover:bg-teal-800" : "bg-rose-600 hover:bg-rose-700"}`}
              >
                {next ? "Bật" : "Tắt"}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

function SwitchButton({ enabled, featureName, onClick }: { enabled: boolean; featureName: string; onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={featureName}
      disabled={pending}
      onClick={onClick}
      className="flex items-center gap-2 rounded-full py-1 pl-2 pr-1 hover:bg-slate-50 disabled:opacity-60"
    >
      <span className={`text-xs font-bold ${enabled ? "text-teal-700" : "text-slate-500"}`}>
        {pending ? "Đang lưu…" : enabled ? "Đang bật" : "Đang tắt"}
      </span>
      <span className={`relative h-[26px] w-[46px] rounded-full transition-colors ${enabled ? "bg-teal-700" : "bg-slate-300"}`}>
        <span
          className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-[left] duration-300 ${enabled ? "left-[23px]" : "left-[3px]"}`}
        />
      </span>
    </button>
  );
}
