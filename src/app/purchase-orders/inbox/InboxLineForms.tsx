"use client";

import { useActionState, useCallback, useMemo, useState } from "react";
import { ClipboardList, Plus, ScanLine, TriangleAlert, X } from "lucide-react";
import SubmitButton from "@/app/components/SubmitButton";
import SerialScannerModal from "@/app/assets/stock-in/SerialScannerModal";
import { checkDuplicateSerialsAction } from "@/app/assets/stock-in/actions";
import {
  confirmPurchaseSupplyAction,
  enterPurchaseSerialsAction,
  reportPurchaseIssueAction,
  type InboxFormState,
} from "./actions";

const SERIAL_MAX_LENGTH = 16;

function ErrorText({ state }: { state: InboxFormState }) {
  if (!state?.error) return null;
  return (
    <p className="flex items-start gap-1.5 text-sm font-medium text-rose-600">
      <TriangleAlert size={15} className="mt-0.5 shrink-0" />
      {state.error}
    </p>
  );
}

/** Thiết bị: nhập S/N (gõ, dán cả danh sách, hoặc quét mã) — tối đa số còn lại. */
export function SerialEntryForm({
  lineId,
  remaining,
  modelLabel,
  isApple,
  defaultWarrantyMonths,
}: {
  lineId: number;
  remaining: number;
  modelLabel: string;
  isApple: boolean;
  defaultWarrantyMonths: number | null;
}) {
  // Hiện ĐỦ số ô bằng số còn phải nhập (SL dòng đã giới hạn ở phiếu order).
  const [serials, setSerials] = useState<string[]>(() => Array.from({ length: remaining }, () => ""));
  const [scanOpen, setScanOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [listText, setListText] = useState("");
  const [listNote, setListNote] = useState<string | null>(null);
  const [state, formAction, isPending] = useActionState<InboxFormState, FormData>(
    enterPurchaseSerialsAction,
    null
  );

  const filled = serials.map((s) => s.trim().toUpperCase()).filter(Boolean);
  const duplicatedInForm = useMemo(() => {
    const seen = new Set<string>();
    const dup = new Set<string>();
    for (const s of filled) {
      if (seen.has(s)) dup.add(s);
      seen.add(s);
    }
    return dup;
  }, [filled]);

  function setAt(index: number, value: string) {
    setSerials((prev) => prev.map((s, i) => (i === index ? value.slice(0, SERIAL_MAX_LENGTH) : s)));
  }

  // Dán cả danh sách (Excel, ghi chú) vào 1 ô -> tự tách ra nhiều ô.
  function handlePaste(index: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const parts = e.clipboardData
      .getData("text")
      .split(/[\n\r,;\t]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length <= 1) return;
    e.preventDefault();
    setSerials((prev) => {
      const next = [...prev];
      parts.forEach((part, i) => {
        const target = index + i;
        if (target >= remaining) return;
        const value = part.slice(0, SERIAL_MAX_LENGTH);
        if (target < next.length) next[target] = value;
        else next.push(value);
      });
      return next;
    });
  }

  const listParts = listText
    .split(/[\n\r,;\t]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  // Dán cả danh sách (VD 27 S/N copy từ Excel) -> điền lần lượt vào các ô trống.
  function applyList() {
    const free = serials.filter((s) => s.trim() === "").length;
    const used = listParts.slice(0, free);
    setSerials((prev) => {
      const next = [...prev];
      let k = 0;
      for (let i = 0; i < next.length && k < used.length; i++) {
        if (next[i].trim() === "") next[i] = used[k++].slice(0, SERIAL_MAX_LENGTH);
      }
      return next;
    });
    const extra = listParts.length - used.length;
    setListNote(
      extra > 0
        ? `Đã điền ${used.length} S/N. Bỏ qua ${extra} S/N cuối vì dòng này chỉ còn ${free} ô trống.`
        : `Đã điền ${used.length} S/N vào các ô.`
    );
    setListText("");
    setListOpen(false);
  }

  const addScanned = useCallback(
    (serial: string) => {
      setSerials((prev) => {
        const value = serial.slice(0, SERIAL_MAX_LENGTH);
        const empty = prev.findIndex((s) => s.trim() === "");
        if (empty >= 0) return prev.map((s, i) => (i === empty ? value : s));
        if (prev.length >= remaining) return prev;
        return [...prev, value];
      });
    },
    [remaining]
  );

  const checkInSystem = useCallback(async (list: string[]) => {
    const result = await checkDuplicateSerialsAction(list);
    return result.existingInSystem;
  }, []);

  const existingInForm = useMemo(
    () => new Map(filled.map((s) => [s.toLowerCase(), "line" as const])),
    [filled]
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="lineId" value={lineId} />
      <input type="hidden" name="serialsJson" value={JSON.stringify(filled)} />

      <div className="grid gap-4 sm:grid-cols-3">
        {/* Bảo hành do thu mua nhập trên phiếu — IT chỉ xem, không chỉnh (server
            cũng lấy từ phiếu, bỏ qua mọi giá trị gửi lên). */}
        <div>
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Bảo hành (theo phiếu order)</span>
          <p className="rounded-2xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700">
            {defaultWarrantyMonths && defaultWarrantyMonths > 0 ? `${defaultWarrantyMonths} tháng` : "Không bảo hành"}
          </p>
        </div>
        <label className="flex items-center gap-2 self-end rounded-2xl border border-slate-200 px-4 py-3 text-sm">
          <input type="checkbox" name="hasAdapter" className="h-4 w-4" />
          Kèm Adapter
        </label>
        <label className="flex items-center gap-2 self-end rounded-2xl border border-slate-200 px-4 py-3 text-sm">
          <input type="checkbox" name="hasCable" className="h-4 w-4" />
          Kèm Cáp sạc
        </label>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-500">
            Serial Number ({filled.length}/{remaining} còn lại) — có thể nhập dần nhiều lần
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setListOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
            >
              <ClipboardList size={16} />
              Dán danh sách
            </button>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
            >
              <ScanLine size={16} />
              Quét mã
            </button>
          </div>
        </div>
        {listOpen && (
          <div className="mb-3 rounded-2xl bg-blue-50 p-4 ring-1 ring-blue-100">
            <p className="mb-2 text-sm font-semibold text-slate-700">
              Dán toàn bộ S/N (mỗi dòng 1 S/N — copy thẳng cột S/N từ Excel cũng được)
            </p>
            <textarea
              value={listText}
              onChange={(e) => setListText(e.target.value)}
              rows={6}
              autoFocus
              className="input-style font-mono uppercase"
              placeholder={"SN0001\nSN0002\nSN0003..."}
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                Nhận được <strong>{listParts.length}</strong> S/N · còn {serials.filter((x) => x.trim() === "").length} ô trống
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setListOpen(false)}
                  className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-white"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={listParts.length === 0}
                  onClick={applyList}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Điền vào các ô
                </button>
              </div>
            </div>
          </div>
        )}
        {listNote && <p className="mb-2 text-sm font-medium text-emerald-700">{listNote}</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {serials.map((serial, index) => {
            const isDup = serial.trim() !== "" && duplicatedInForm.has(serial.trim().toUpperCase());
            return (
              <div key={index} className="flex items-center gap-1.5">
                <span className="w-7 text-right text-xs text-slate-400">{index + 1}</span>
                <input
                  value={serial}
                  onChange={(e) => setAt(index, e.target.value)}
                  onPaste={(e) => handlePaste(index, e)}
                  maxLength={SERIAL_MAX_LENGTH}
                  className={`input-style py-2 uppercase ${isDup ? "border-rose-400 bg-rose-50" : ""}`}
                  placeholder="S/N"
                />
                {serials.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSerials((prev) => prev.filter((_, i) => i !== index))}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                    aria-label="Bỏ ô"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {serials.length < remaining && (
          <button
            type="button"
            onClick={() => setSerials((prev) => [...prev, ...Array.from({ length: Math.min(5, remaining - prev.length) }, () => "")])}
            className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-blue-600"
          >
            <Plus size={15} />
            Thêm ô
          </button>
        )}
        {duplicatedInForm.size > 0 && (
          <p className="mt-2 text-sm text-rose-600">Serial bị lặp trong danh sách: {[...duplicatedInForm].join(", ")}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <ErrorText state={state} />
        <SubmitButton
          pending={isPending}
          disabled={filled.length === 0 || duplicatedInForm.size > 0}
          className="rounded-2xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Nhập kho {filled.length > 0 ? `${filled.length} thiết bị` : ""}
        </SubmitButton>
      </div>

      {scanOpen && (
        <SerialScannerModal
          title={`Quét S/N — ${modelLabel}`}
          maxLength={SERIAL_MAX_LENGTH}
          defaultStripApplePrefix={isApple}
          existingInForm={existingInForm}
          onAdd={addScanned}
          checkInSystem={checkInSystem}
          onClose={() => setScanOpen(false)}
        />
      )}
    </form>
  );
}

/** Vật tư: xác nhận số lượng thực nhận + chọn vật tư ở kho (hoặc tạo mới). */
export function SupplyConfirmForm({
  lineId,
  remaining,
  unit,
  supplies,
  suggestedSupplyId,
}: {
  lineId: number;
  remaining: number;
  unit: string;
  supplies: { id: number; code: string; name: string; unit: string; quantity: number }[];
  suggestedSupplyId: number | null;
}) {
  const [target, setTarget] = useState<string>(
    suggestedSupplyId ? String(suggestedSupplyId) : supplies.length === 0 ? "new" : ""
  );
  const [state, formAction, isPending] = useActionState<InboxFormState, FormData>(
    confirmPurchaseSupplyAction,
    null
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="lineId" value={lineId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Số lượng thực nhận ({unit})</span>
          <input
            type="number"
            name="quantity"
            min={1}
            max={remaining}
            defaultValue={remaining}
            className="input-style"
            required
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Cộng vào vật tư ở kho này</span>
          <select name="supplyTarget" value={target} onChange={(e) => setTarget(e.target.value)} className="input-style" required>
            <option value="" disabled>
              — Chọn vật tư —
            </option>
            {supplies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name} (tồn {s.quantity} {s.unit})
              </option>
            ))}
            <option value="new">+ Tạo vật tư mới ở kho này</option>
          </select>
        </label>
        {target === "new" && (
          <>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-500">Mã vật tư mới</span>
              <input name="newCode" maxLength={50} className="input-style uppercase" placeholder="VD: MOUSE-LOGI-HCM" required />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-500">Tồn tối thiểu (cảnh báo)</span>
              <input type="number" name="minQuantity" min={0} defaultValue={0} className="input-style" />
            </label>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <ErrorText state={state} />
        <SubmitButton
          pending={isPending}
          className="rounded-2xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700"
        >
          Xác nhận nhập kho
        </SubmitButton>
      </div>
    </form>
  );
}

/** Báo sai lệch: phiếu chuyển về thu mua sửa. */
export function ReportIssueForm({ lineId }: { lineId: number }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, isPending] = useActionState<InboxFormState, FormData>(
    reportPurchaseIssueAction,
    null
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50"
      >
        <TriangleAlert size={15} />
        Báo sai lệch
      </button>
    );
  }

  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
      <input type="hidden" name="lineId" value={lineId} />
      <label className="block">
        <span className="mb-1.5 block text-xs font-bold text-rose-700">
          Mô tả sai lệch (thiếu hàng, sai model, hàng lỗi...) — phiếu sẽ chuyển về thu mua sửa
        </span>
        <textarea name="issueNote" rows={3} className="input-style" required minLength={5} maxLength={1000} />
      </label>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <ErrorText state={state} />
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-sm font-semibold text-slate-500">
          Đóng
        </button>
        <SubmitButton
          pending={isPending}
          pendingText="Đang gửi..."
          className="rounded-2xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
        >
          Gửi báo sai lệch
        </SubmitButton>
      </div>
    </form>
  );
}
