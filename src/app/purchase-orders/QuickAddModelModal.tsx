"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Plus, TriangleAlert, X } from "lucide-react";
import ModelCodeCategoryFields from "@/app/models/new/ModelCodeCategoryFields";
import SmartSelect from "@/app/models/[id]/SmartSelect";
import { quickCreateModelAction } from "@/app/models/new/actions";
import type { CatalogModel } from "@/modules/purchase/purchase-order.service";

export type ModelOptions = {
  category: string[];
  brand: string[];
  cpu: string[];
  ram: string[];
  storage: string[];
};

// Popup "Thêm model" ngay trong phiếu Order — không rời trang, phiếu đang
// nhập dở không bị mất. Dùng lại đúng các ô của trang Thêm Model (Loại + Model
// Code tự gợi ý tiền tố, Brand, cấu hình) và cùng logic kiểm trùng ở server
// (quickCreateModelAction -> createModelFromForm).
export default function QuickAddModelModal({
  options,
  onCreated,
  onClose,
}: {
  options: ModelOptions;
  onCreated: (model: CatalogModel) => void;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Form này nằm trong portal nhưng sự kiện React vẫn nổi lên form phiếu
    // Order bên ngoài — chặn lại để không submit nhầm phiếu.
    e.stopPropagation();
    setPending(true);
    setError(null);
    try {
      const result = await quickCreateModelAction(new FormData(e.currentTarget));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onCreated({ ...result.model, stock: {} });
    } catch {
      setError("Không tạo được model (mất kết nối hoặc hết phiên đăng nhập) — vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 px-4 py-6 backdrop-blur-sm">
      <div className="max-h-full w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Plus size={18} className="text-blue-600" />
            Thêm model mới
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 [&_input]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:border-slate-200 [&_input]:bg-slate-50 [&_input]:px-3 [&_input]:py-2 [&_input]:text-sm [&_input]:outline-none [&_input:focus]:border-blue-400 [&_input:focus]:bg-white [&_label]:mb-1.5 [&_label]:block [&_label]:text-xs [&_label]:font-bold [&_label]:text-slate-500 [&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:border-slate-200 [&_select]:bg-slate-50 [&_select]:px-3 [&_select]:py-2 [&_select]:text-sm [&_select]:outline-none [&_select:focus]:border-blue-400 [&_select:focus]:bg-white"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <ModelCodeCategoryFields categoryOptions={options.category} />
            <SmartSelect label="Brand" name="brand" options={options.brand} required />
            <div>
              <label>
                Model Name <span className="text-red-500">*</span>
              </label>
              <input name="modelName" required maxLength={200} placeholder="VD: MacBook Pro M4 14 16/512" />
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Cấu hình mặc định (không bắt buộc)
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <SmartSelect label="CPU" name="defaultCpu" options={options.cpu} />
              <SmartSelect label="RAM" name="defaultRam" options={options.ram} />
              <SmartSelect label="SSD / Storage" name="defaultStorage" options={options.storage} />
            </div>
          </div>

          {error && (
            <p className="flex items-start gap-1.5 text-sm font-medium text-rose-600">
              <TriangleAlert size={15} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {pending && <Loader2 size={16} className="animate-spin" />}
              {pending ? "Đang tạo..." : "Tạo model"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
