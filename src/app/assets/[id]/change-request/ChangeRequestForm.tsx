"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Send, TriangleAlert } from "lucide-react";
import HandoverPhotoPicker, { useHandoverPhotoPicker } from "@/app/components/HandoverPhotoPicker";
import ModelPicker from "../edit/ModelPicker";
import { submitChangeRequestAction, type ChangeRequestState } from "../change-request-actions";

type ModelItem = {
  id: number;
  modelCode: string | null;
  brand: string;
  modelName: string;
  category: { name: string };
  defaultCpu: string | null;
  defaultRam: string | null;
  defaultStorage: string | null;
  defaultScreen: string | null;
  defaultGpu: string | null;
};

type Current = {
  assetTag: string;
  serialNumber: string;
  modelId: number;
  color: string;
  condition: string;
  actualCpu: string;
  actualRam: string;
  actualStorage: string;
  actualScreen: string;
  actualGpu: string;
  note: string;
  hasAdapter: boolean;
  hasCable: boolean;
};

const CONFIG = [
  ["actualCpu", "CPU / Chip", "defaultCpu"],
  ["actualRam", "RAM", "defaultRam"],
  ["actualStorage", "Ổ cứng / SSD", "defaultStorage"],
  ["actualScreen", "Màn hình", "defaultScreen"],
  ["actualGpu", "GPU", "defaultGpu"],
] as const;

// Khớp giới hạn số ảnh ở server (CHANGE_REQUEST_PHOTO_MAX_COUNT).
const MAX_PHOTOS = 5;

export default function ChangeRequestForm({
  assetId,
  current,
  models,
}: {
  assetId: number;
  current: Current;
  models: ModelItem[];
}) {
  const [state, formAction, isPending] = useActionState<ChangeRequestState, FormData>(submitChangeRequestAction, null);
  const [values, setValues] = useState<Current>(current);
  const [reason, setReason] = useState("");
  const picker = useHandoverPhotoPicker(MAX_PHOTOS);
  const model = models.find((m) => m.id === values.modelId);

  function set<K extends keyof Current>(key: K, value: Current[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  // Đổi Model -> xoá cấu hình thực tế để dùng mặc định Model mới (giống form
  // Chỉnh sửa của Admin); IT vẫn gõ lại nếu máy có cấu hình khác.
  function changeModel(id: string) {
    setValues((prev) => ({
      ...prev,
      modelId: Number(id),
      actualCpu: "",
      actualRam: "",
      actualStorage: "",
      actualScreen: "",
      actualGpu: "",
    }));
  }

  const changed = useMemo(() => {
    const norm = (v: string) => v.trim();
    const out = new Set<keyof Current>();
    (Object.keys(current) as (keyof Current)[]).forEach((k) => {
      if (k === "hasAdapter" || k === "hasCable") {
        if (values[k] !== current[k]) out.add(k);
        return;
      }
      const a = k === "serialNumber" ? norm(String(values[k])).toUpperCase() : norm(String(values[k]));
      const b = k === "serialNumber" ? norm(String(current[k])).toUpperCase() : norm(String(current[k]));
      if (a !== b) out.add(k);
    });
    return out;
  }, [values, current]);

  const canSubmit = changed.size > 0 && reason.trim().length >= 5 && picker.photos.length > 0 && !picker.busy;

  const ring = (k: keyof Current) => (changed.has(k) ? "!border-amber-400 !bg-amber-50" : "");

  return (
    <form
      action={(formData) => {
        picker.appendTo(formData);
        formAction(formData);
      }}
      className="space-y-5"
    >
      <input type="hidden" name="assetId" value={assetId} />
      <input type="hidden" name="modelId" value={values.modelId} />

      {state?.error && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 p-4 text-sm font-medium text-rose-700 ring-1 ring-rose-100">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      )}

      <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
        <h2 className="text-base font-bold text-slate-900">Thông tin đúng</h2>
        <p className="mb-4 text-xs text-slate-500">Sửa các ô bị sai — ô đã thay đổi sẽ tô vàng. Giá trị gốc hiện bên dưới mỗi ô.</p>

        <div className="mb-4">
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Model thiết bị</span>
          <div className={changed.has("modelId") ? "rounded-2xl ring-2 ring-amber-300" : ""}>
            <ModelPicker models={models} value={String(values.modelId)} onChange={changeModel} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Asset Tag" name="assetTag" value={values.assetTag} original={current.assetTag} onChange={(v) => set("assetTag", v)} extra={ring("assetTag")} required />
          <Field label="Serial Number" name="serialNumber" value={values.serialNumber} original={current.serialNumber} onChange={(v) => set("serialNumber", v)} extra={`uppercase ${ring("serialNumber")}`} required />
          <Field label="Màu sắc" name="color" value={values.color} original={current.color} onChange={(v) => set("color", v)} extra={ring("color")} />
          <Field label="Tình trạng" name="condition" value={values.condition} original={current.condition} onChange={(v) => set("condition", v)} extra={ring("condition")} />
        </div>

        <h3 className="mt-5 mb-1 text-sm font-bold text-slate-900">Cấu hình thực tế</h3>
        <p className="mb-3 text-xs text-slate-500">Để trống = dùng cấu hình mặc định của Model.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CONFIG.map(([key, label, def]) => (
            <Field
              key={key}
              label={label}
              name={key}
              value={values[key]}
              original={current[key]}
              placeholder={model?.[def] ?? ""}
              onChange={(v) => set(key, v)}
              extra={ring(key)}
            />
          ))}
        </div>

        <h3 className="mt-5 mb-2 text-sm font-bold text-slate-900">Phụ kiện đi kèm</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["hasAdapter", "Kèm Adapter"],
              ["hasCable", "Kèm Cáp sạc"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                changed.has(key) ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-slate-50"
              }`}
            >
              <input
                type="checkbox"
                name={key}
                checked={values[key]}
                onChange={(e) => set(key, e.target.checked)}
                className="h-4 w-4 accent-teal-700"
              />
              <span className="flex-1 text-slate-800">{label}</span>
              {changed.has(key) && (
                <span className="text-[11px] font-normal text-slate-400">Gốc: {current[key] ? "Có" : "Không"}</span>
              )}
            </label>
          ))}
        </div>

        <div className="mt-4">
          <Field label="Ghi chú thiết bị" name="note" value={values.note} original={current.note} onChange={(v) => set("note", v)} extra={ring("note")} />
        </div>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
        <label className="block">
          <span className="mb-1.5 block text-sm font-bold text-slate-900">
            Lý do sửa <span className="text-rose-500">*</span>
          </span>
          <textarea
            name="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={1000}
            className="input-style"
            placeholder="VD: Lúc nhập kho gõ nhầm 1 ký tự S/N (8 thành B), đối chiếu tem dưới đáy máy."
          />
        </label>

        <div className="mt-4">
          <HandoverPhotoPicker
            picker={picker}
            label="Ảnh bằng chứng (bắt buộc)"
            hint="Chụp tem S/N, hộp máy hoặc màn hình thông tin cấu hình. Kéo thả hoặc dán ảnh cũng được — tối đa 5 ảnh."
            disabled={isPending}
          />
          {picker.photos.length === 0 && (
            <p className="mt-2 text-xs font-semibold text-rose-600">Cần ít nhất 1 ảnh để Admin đối chiếu.</p>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="mr-auto text-sm text-slate-500">
          {changed.size > 0 ? `${changed.size} thông tin thay đổi` : "Chưa thay đổi thông tin nào"}
        </span>
        <Link href={`/assets/${assetId}`} className="rounded-2xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100">
          Huỷ
        </Link>
        <button
          type="submit"
          disabled={!canSubmit || isPending}
          className="inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-3 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Send size={16} />
          {isPending ? "Đang gửi…" : "Gửi Admin duyệt"}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  name,
  value,
  original,
  onChange,
  placeholder,
  extra = "",
  required,
}: {
  label: string;
  name: string;
  value: string;
  original: string;
  onChange: (v: string) => void;
  placeholder?: string;
  extra?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-bold text-slate-500">
        {label} {required && <span className="text-rose-500">*</span>}
      </span>
      <input
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={500}
        className={`input-style ${extra}`}
      />
      {value.trim() !== original.trim() && (
        <span className="mt-1 block text-[11px] text-slate-400">Gốc: {original || "(trống)"}</span>
      )}
    </label>
  );
}
