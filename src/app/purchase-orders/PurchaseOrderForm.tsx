"use client";

import { useActionState, useMemo, useRef, useState, useEffect } from "react";
import { Plus, Search, Trash2, TriangleAlert, Package, Monitor } from "lucide-react";
import SubmitButton from "@/app/components/SubmitButton";
import {
  formatMoney,
  normalizeSupplyName,
  PURCHASE_CURRENCIES,
  PURCHASE_LINE_MAX_QTY,
  PURCHASE_WARRANTY_OPTIONS,
  type PurchaseItemTypeValue,
} from "@/modules/purchase/purchase-order.helpers";
import type { CatalogModel, CatalogSupply } from "@/modules/purchase/purchase-order.service";
import { savePurchaseOrderAction, type PurchaseFormState } from "./actions";
import QuickAddModelModal, { type ModelOptions } from "./QuickAddModelModal";

type Warehouse = { id: number; code: string; name: string };

export type PurchaseFormLine = {
  id: number | null;
  itemType: PurchaseItemTypeValue;
  modelId: number | null;
  // ASSET: nhãn model đã chọn (hiển thị) · SUPPLY: tên vật tư
  label: string;
  unit: string;
  warehouseId: number | null;
  quantity: string;
  unitPrice: string;
  warrantyMonths: string;
  note: string;
  doneQty: number;
  issueNote: string | null;
  issueReportedBy: string | null;
};

type Line = PurchaseFormLine & { key: string };

let keySeq = 0;
function newKey() {
  keySeq += 1;
  return `l${keySeq}-${Date.now()}`;
}

function emptyLine(defaultWarehouseId: number | null): Line {
  return {
    key: newKey(),
    id: null,
    itemType: "ASSET",
    modelId: null,
    label: "",
    unit: "",
    warehouseId: defaultWarehouseId,
    quantity: "1",
    unitPrice: "",
    warrantyMonths: "12",
    note: "",
    doneQty: 0,
    issueNote: null,
    issueReportedBy: null,
  };
}

// Tồn của ĐÚNG kho nhận đã chọn (chọn kho trước rồi mới tìm hàng).
function stockAt(stock: Record<number, number>, warehouse: Warehouse | null) {
  if (!warehouse) return "";
  return `Tồn tại ${warehouse.code}: ${stock[warehouse.id] ?? 0}`;
}

function toNumber(value: string) {
  const n = Number(String(value).replace(/[\s,]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export default function PurchaseOrderForm({
  order,
  models,
  supplies,
  warehouses,
  canAddModel,
  modelOptions,
}: {
  order: {
    id: number;
    vendorName: string;
    currency: string;
    expectedDate: string;
    note: string;
    lines: PurchaseFormLine[];
  } | null;
  models: CatalogModel[];
  supplies: CatalogSupply[];
  warehouses: Warehouse[];
  canAddModel: boolean;
  modelOptions: ModelOptions;
}) {
  const defaultWarehouseId = warehouses.length === 1 ? warehouses[0].id : null;
  const [lines, setLines] = useState<Line[]>(() =>
    order && order.lines.length > 0
      ? order.lines.map((line) => ({ ...line, key: newKey() }))
      : [emptyLine(defaultWarehouseId)]
  );
  const [state, formAction, isPending] = useActionState<PurchaseFormState, FormData>(
    savePurchaseOrderAction,
    null
  );

  // Model vừa tạo qua popup — thêm vào danh sách ngay, không cần tải lại trang.
  const [createdModels, setCreatedModels] = useState<CatalogModel[]>([]);
  const allModels = useMemo(() => {
    const known = new Set(models.map((m) => m.id));
    return [...models, ...createdModels.filter((m) => !known.has(m.id))];
  }, [models, createdModels]);
  // Popup Thêm model: key dòng sẽ được chọn model mới ("" = chỉ thêm vào danh sách).
  const [quickAddFor, setQuickAddFor] = useState<string | null>(null);

  const modelById = useMemo(() => new Map(allModels.map((m) => [m.id, m])), [allModels]);
  const supplyByKey = useMemo(() => new Map(supplies.map((s) => [s.key, s])), [supplies]);

  function update(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  const linesJson = JSON.stringify(
    lines.map((line) => ({
      id: line.id,
      itemType: line.itemType,
      modelId: line.itemType === "ASSET" ? line.modelId : null,
      supplyName: line.itemType === "SUPPLY" ? line.label : "",
      unit: line.unit,
      warehouseId: line.warehouseId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      warrantyMonths: line.itemType === "ASSET" ? line.warrantyMonths : null,
      note: line.note,
    }))
  );

  const grandTotal = lines.reduce(
    (sum, line) => sum + toNumber(line.quantity) * toNumber(line.unitPrice),
    0
  );

  return (
    <>
    <form action={formAction} className="space-y-6">
      {order && <input type="hidden" name="orderId" value={order.id} />}
      <input type="hidden" name="linesJson" value={linesJson} />

      <section className="grid gap-4 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Nhà cung cấp</span>
          <input name="vendorName" defaultValue={order?.vendorName ?? ""} maxLength={200} className="input-style" placeholder="VD: FPT, Apple Store..." />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Tiền tệ</span>
          <select name="currency" defaultValue={order?.currency || "USD"} className="input-style">
            {PURCHASE_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
            {/* Phiếu cũ nhập tay mã khác — vẫn hiện để không mất giá trị khi sửa */}
            {order?.currency && !PURCHASE_CURRENCIES.some((c) => c.code === order.currency) && (
              <option value={order.currency}>{order.currency} (cũ)</option>
            )}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Ngày dự kiến hàng về</span>
          <input type="date" name="expectedDate" defaultValue={order?.expectedDate ?? ""} className="input-style" />
        </label>
        <label className="block sm:col-span-2 lg:col-span-1">
          <span className="mb-1.5 block text-xs font-bold text-slate-500">Ghi chú phiếu</span>
          <input name="note" defaultValue={order?.note ?? ""} maxLength={2000} className="input-style" placeholder="Số PO/hợp đồng, người duyệt..." />
        </label>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-slate-900">Hàng đặt ({lines.length} dòng)</h3>
          {canAddModel && (
            <button
              type="button"
              onClick={() => {
                // Gán model mới vào dòng thiết bị đầu tiên chưa chọn model (nếu có).
                const target = lines.find((l) => l.itemType === "ASSET" && !l.modelId && l.doneQty === 0);
                setQuickAddFor(target ? target.key : "");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
            >
              <Plus size={15} />
              Thêm model mới
            </button>
          )}
        </div>

        {lines.map((line, index) => {
          const locked = line.doneQty > 0;
          const lineTotal = toNumber(line.quantity) * toNumber(line.unitPrice);
          const stock =
            line.itemType === "ASSET"
              ? line.modelId
                ? modelById.get(line.modelId)?.stock ?? {}
                : null
              : line.label
                ? supplyByKey.get(normalizeSupplyName(line.label))?.stock ?? {}
                : null;
          const selectedWarehouse = warehouses.find((w) => w.id === line.warehouseId) ?? null;

          return (
            <div key={line.key} className="rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-400">#{index + 1}</span>
                  <div className="inline-flex rounded-xl border border-slate-200 p-0.5">
                    {(["ASSET", "SUPPLY"] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        disabled={locked}
                        onClick={() =>
                          update(line.key, {
                            itemType: type,
                            modelId: null,
                            label: "",
                            unit: "",
                          })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed ${
                          line.itemType === type ? "bg-blue-600 text-white" : "text-slate-500 hover:bg-slate-50"
                        }`}
                      >
                        {type === "ASSET" ? <Monitor size={14} /> : <Package size={14} />}
                        {type === "ASSET" ? "Thiết bị" : "Vật tư"}
                      </button>
                    ))}
                  </div>
                  {locked && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
                      Kho đã nhập {line.doneQty}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={locked || lines.length === 1}
                  onClick={() => setLines((prev) => prev.filter((item) => item.key !== line.key))}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 size={14} />
                  Xoá dòng
                </button>
              </div>

              {line.issueNote && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                  <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                  <span>
                    <b>Kho báo sai lệch</b>
                    {line.issueReportedBy ? ` (${line.issueReportedBy})` : ""}: {line.issueNote}
                  </span>
                </div>
              )}

              <div className="grid gap-3 lg:grid-cols-12">
                <label className="block lg:col-span-3">
                  <span className="mb-1.5 block text-xs font-bold text-slate-500">1. Kho nhận</span>
                  <select
                    value={line.warehouseId ?? ""}
                    disabled={locked}
                    onChange={(e) => update(line.key, { warehouseId: e.target.value ? Number(e.target.value) : null })}
                    className="input-style"
                  >
                    <option value="">— Chọn kho nhận trước —</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} - {w.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="lg:col-span-5">
                  <span className="mb-1.5 block text-xs font-bold text-slate-500">
                    {line.itemType === "ASSET" ? "2. Model thiết bị" : "2. Tên vật tư"}
                  </span>
                  {line.itemType === "ASSET" ? (
                    <ModelPicker
                      models={allModels}
                      onAddNew={canAddModel ? () => setQuickAddFor(line.key) : undefined}
                      warehouse={selectedWarehouse}
                      value={line.modelId}
                      label={line.label}
                      disabled={locked || !selectedWarehouse}
                      onSelect={(model) => update(line.key, { modelId: model.id, label: model.label })}
                    />
                  ) : (
                    <SupplyPicker
                      supplies={supplies}
                      warehouse={selectedWarehouse}
                      value={line.label}
                      disabled={locked || !selectedWarehouse}
                      onChange={(name, unit) =>
                        update(line.key, unit !== undefined ? { label: name, unit } : { label: name })
                      }
                    />
                  )}
                  {stock && selectedWarehouse && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      <b className="text-slate-700">{stockAt(stock, selectedWarehouse)}</b>
                    </p>
                  )}
                </div>

                <label className="block lg:col-span-2">
                  <span className="mb-1.5 block text-xs font-bold text-slate-500">
                    Số lượng{line.itemType === "SUPPLY" && line.unit ? ` (${line.unit})` : ""}
                  </span>
                  <input
                    type="number"
                    min={Math.max(1, line.doneQty)}
                    max={PURCHASE_LINE_MAX_QTY}
                    step={1}
                    value={line.quantity}
                    onChange={(e) => update(line.key, { quantity: e.target.value })}
                    className="input-style"
                  />
                </label>

                <label className="block lg:col-span-2">
                  <span className="mb-1.5 block text-xs font-bold text-slate-500">Đơn giá</span>
                  <input
                    inputMode="decimal"
                    maxLength={18}
                    value={line.unitPrice}
                    onChange={(e) => update(line.key, { unitPrice: e.target.value })}
                    className="input-style"
                    placeholder="0"
                  />
                </label>

                {line.itemType === "ASSET" ? (
                  <label className="block lg:col-span-3">
                    <span className="mb-1.5 block text-xs font-bold text-slate-500">Bảo hành</span>
                    <select
                      value={line.warrantyMonths}
                      onChange={(e) => update(line.key, { warrantyMonths: e.target.value })}
                      className="input-style"
                    >
                      <option value="0">Không bảo hành</option>
                      {PURCHASE_WARRANTY_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m} tháng
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="block lg:col-span-3">
                    <span className="mb-1.5 block text-xs font-bold text-slate-500">Đơn vị tính</span>
                    <UnitSelect
                      value={line.unit}
                      disabled={locked}
                      onChange={(unit) => update(line.key, { unit })}
                    />
                  </label>
                )}

                <label className="block lg:col-span-6">
                  <span className="mb-1.5 block text-xs font-bold text-slate-500">Ghi chú dòng</span>
                  <input
                    value={line.note}
                    maxLength={500}
                    onChange={(e) => update(line.key, { note: e.target.value })}
                    className="input-style"
                    placeholder="Màu, cấu hình, ghi chú cho kho..."
                  />
                </label>

                <div className="flex items-end lg:col-span-3">
                  <p className="w-full rounded-2xl bg-slate-50 px-4 py-3 text-right text-sm">
                    <span className="text-slate-500">Thành tiền: </span>
                    <b className="text-slate-900">{formatMoney(lineTotal)}</b>
                  </p>
                </div>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setLines((prev) => [...prev, emptyLine(defaultWarehouseId)])}
          className="inline-flex items-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 px-5 py-3 text-sm font-semibold text-slate-600 hover:border-blue-400 hover:text-blue-600"
        >
          <Plus size={18} />
          Thêm dòng hàng
        </button>
      </section>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-4 backdrop-blur sm:-mx-6 sm:px-6">
        <p className="text-sm text-slate-600">
          Tổng tiền: <b className="text-lg text-slate-900">{formatMoney(grandTotal)}</b>
        </p>
        <div className="flex items-center gap-3">
          {state?.error && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-rose-600">
              <TriangleAlert size={15} className="shrink-0" />
              {state.error}
            </p>
          )}
          <SubmitButton
            pending={isPending}
            className="rounded-2xl bg-teal-700 px-6 py-3 text-sm font-bold text-white shadow-sm hover:shadow-md"
          >
            {order ? "Lưu phiếu" : "Tạo phiếu (Nháp)"}
          </SubmitButton>
        </div>
      </div>
    </form>

    {quickAddFor !== null && (
      <QuickAddModelModal
        options={modelOptions}
        onClose={() => setQuickAddFor(null)}
        onCreated={(model) => {
          setCreatedModels((prev) => [...prev, model]);
          if (quickAddFor) update(quickAddFor, { modelId: model.id, label: model.label });
          setQuickAddFor(null);
        }}
      />
    )}
    </>
  );
}

const MAX_RESULTS = 12;

function useOutsideClose(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function handle(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [onClose]);
  return ref;
}

function ModelPicker({
  models,
  onAddNew,
  warehouse,
  value,
  label,
  disabled,
  onSelect,
}: {
  models: CatalogModel[];
  onAddNew?: () => void;
  warehouse: Warehouse | null;
  value: number | null;
  label: string;
  disabled: boolean;
  onSelect: (model: CatalogModel) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useOutsideClose(() => setOpen(false));

  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = words.length
      ? models.filter((m) => {
          const hay = `${m.label} ${m.modelCode ?? ""} ${m.category}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        })
      : models;
    const inStock = (m: CatalogModel) => (warehouse ? m.stock[warehouse.id] ?? 0 : 0);
    return [...list].sort((a, b) => inStock(b) - inStock(a)).slice(0, MAX_RESULTS);
  }, [models, query, warehouse]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="input-style flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-70"
      >
        <span className={value ? "truncate text-slate-900" : "text-slate-400"}>
          {value ? label : warehouse ? "Gõ tên sản phẩm để tìm..." : "Chọn kho nhận trước"}
        </span>
        <Search size={16} className="shrink-0 text-slate-400" />
      </button>
      {open && !disabled && (
        <div className="absolute z-30 mt-1 w-full min-w-[320px] rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-2 shadow-xl">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tên, mã model, loại..."
            className="mb-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400"
          />
          <ul className="max-h-72 overflow-y-auto">
            {results.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(m);
                    setOpen(false);
                    setQuery("");
                  }}
                  className="w-full rounded-xl px-3 py-2 text-left hover:bg-blue-50"
                >
                  <p className="text-sm font-semibold text-slate-900">
                    {m.label}
                    {m.modelCode && <span className="ml-2 text-xs font-normal text-slate-400">{m.modelCode}</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {m.category} · {stockAt(m.stock, warehouse)}
                  </p>
                </button>
              </li>
            ))}
            {results.length === 0 && (
              <li className="px-3 py-4 text-center text-sm text-slate-500">Không có model phù hợp.</li>
            )}
          </ul>
          {onAddNew && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onAddNew();
              }}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-blue-300 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
            >
              <Plus size={15} />
              Không thấy model? Thêm model mới
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SupplyPicker({
  supplies,
  warehouse,
  value,
  disabled,
  onChange,
}: {
  supplies: CatalogSupply[];
  warehouse: Warehouse | null;
  value: string;
  disabled: boolean;
  onChange: (name: string, unit?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(() => setOpen(false));

  const results = useMemo(() => {
    const words = value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = words.length
      ? supplies.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
      : supplies;
    const inStock = (s: CatalogSupply) => (warehouse ? s.stock[warehouse.id] ?? 0 : 0);
    return [...list].sort((a, b) => inStock(b) - inStock(a)).slice(0, MAX_RESULTS);
  }, [supplies, value, warehouse]);

  return (
    <div ref={ref} className="relative">
      <input
        value={value}
        disabled={disabled}
        maxLength={200}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        placeholder={warehouse ? "Gõ tên vật tư (có sẵn hoặc mới)..." : "Chọn kho nhận trước"}
        className="input-style"
      />
      {open && !disabled && results.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-72 w-full min-w-[320px] overflow-y-auto rounded-3xl bg-white shadow-sm ring-1 ring-slate-100 p-2 shadow-xl">
          {results.map((s) => (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => {
                  onChange(s.name, s.unit);
                  setOpen(false);
                }}
                className="w-full rounded-xl px-3 py-2 text-left hover:bg-blue-50"
              >
                <p className="text-sm font-semibold text-slate-900">
                  {s.name} <span className="text-xs font-normal text-slate-400">({s.unit})</span>
                </p>
                <p className="text-xs text-slate-500">{stockAt(s.stock, warehouse)}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Đơn vị tính vật tư: chọn nhanh m / cuộn / cái, hoặc "Khác" để tự gõ.
const UNIT_PRESETS = ["m", "cuộn", "cái"] as const;
const UNIT_OTHER = "__other";

function UnitSelect({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (unit: string) => void;
}) {
  const isPreset = (UNIT_PRESETS as readonly string[]).includes(value);
  // Đang gõ đơn vị khác (kể cả khi ô còn trống sau khi chọn "Khác").
  const [otherMode, setOtherMode] = useState(!isPreset && value !== "");
  const showOther = otherMode || (!isPreset && value !== "");

  return (
    <div className="flex gap-2">
      <select
        value={showOther ? UNIT_OTHER : value}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.value === UNIT_OTHER) {
            setOtherMode(true);
            onChange("");
          } else {
            setOtherMode(false);
            onChange(e.target.value);
          }
        }}
        className="input-style"
      >
        <option value="" disabled>
          — Chọn —
        </option>
        {UNIT_PRESETS.map((unit) => (
          <option key={unit} value={unit}>
            {unit}
          </option>
        ))}
        <option value={UNIT_OTHER}>Khác...</option>
      </select>
      {showOther && (
        <input
          autoFocus
          value={value}
          disabled={disabled}
          maxLength={30}
          onChange={(e) => onChange(e.target.value)}
          className="input-style"
          placeholder="VD: hộp, bộ"
        />
      )}
    </div>
  );
}
