"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Printer } from "lucide-react";

// Khổ tem phổ biến của máy in tem (Brother QL, Zebra, Xprinter...). Chọn khổ
// đúng với cuộn tem đang lắp; lựa chọn được nhớ trên máy này cho lần sau.
const SIZES = [
  { key: "50x30", label: "50 × 30 mm", w: 50, h: 30 },
  { key: "62x29", label: "62 × 29 mm (Brother DK-11209)", w: 62, h: 29 },
  { key: "40x30", label: "40 × 30 mm", w: 40, h: 30 },
  { key: "60x40", label: "60 × 40 mm", w: 60, h: 40 },
] as const;
type SizeKey = (typeof SIZES)[number]["key"];
const STORE_KEY = "itams.labelSize";

export default function LabelSheet({
  assetId,
  assetTag,
  serialNumber,
  modelLabel,
  warehouseCode,
}: {
  assetId: number;
  assetTag: string;
  serialNumber: string;
  modelLabel: string;
  warehouseCode: string;
}) {
  const [sizeKey, setSizeKey] = useState<SizeKey>("50x30");
  const [copies, setCopies] = useState(1);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc 1 lần từ trình duyệt
    setOrigin(window.location.origin);
    try {
      const saved = window.localStorage.getItem(STORE_KEY);
      if (saved && SIZES.some((s) => s.key === saved)) setSizeKey(saved as SizeKey);
    } catch {
      /* localStorage bị chặn — dùng khổ mặc định */
    }
  }, []);

  function pick(key: SizeKey) {
    setSizeKey(key);
    try {
      window.localStorage.setItem(STORE_KEY, key);
    } catch {
      /* bỏ qua */
    }
  }

  const size = SIZES.find((s) => s.key === sizeKey) ?? SIZES[0];
  const qrMm = size.h - 6; // QR vuông, chừa lề trên dưới
  const url = origin ? `${origin}/assets/${assetId}` : "";

  const label = (
    <div
      className="label-box flex items-center gap-[2mm] overflow-hidden bg-white text-black"
      style={{ width: `${size.w}mm`, height: `${size.h}mm`, padding: "2.5mm" }}
    >
      <div style={{ width: `${qrMm}mm`, height: `${qrMm}mm` }} className="shrink-0">
        {url && <QRCodeSVG value={url} size={256} level="M" style={{ width: "100%", height: "100%" }} />}
      </div>
      <div className="min-w-0 flex-1 leading-tight">
        <p style={{ fontSize: "5.5pt" }} className="font-semibold tracking-wide uppercase">
          ITAMS{warehouseCode ? ` · ${warehouseCode}` : ""}
        </p>
        <p style={{ fontSize: size.h >= 40 ? "10pt" : "8pt" }} className="mt-[0.6mm] font-extrabold break-all">
          {serialNumber}
        </p>
        <p style={{ fontSize: "6.5pt" }} className="mt-[0.4mm] font-semibold break-all">
          {assetTag}
        </p>
        <p style={{ fontSize: "5.5pt" }} className="mt-[0.6mm] line-clamp-2">
          {modelLabel}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      {/* Khổ giấy in = đúng khổ tem, không lề, mỗi tem 1 trang */}
      <style>{`@page { size: ${size.w}mm ${size.h}mm; margin: 0; }
        @media print { body { background: #fff !important; } .label-page { break-after: page; } .label-page:last-child { break-after: auto; } }`}</style>

      <div className="mx-auto max-w-xl p-6 print:hidden">
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900">In tem thiết bị</h1>
        <p className="mt-1 text-sm text-slate-500">
          Chọn khổ tem đúng cuộn đang lắp trên máy in, rồi bấm In. Trong hộp thoại in, chọn máy in tem và để tỉ lệ 100%.
        </p>

        <div className="mt-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
          <span className="mb-2 block text-xs font-bold text-slate-500">Khổ tem</span>
          <div className="flex flex-wrap gap-2">
            {SIZES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => pick(s.key)}
                className={`rounded-2xl px-3 py-2 text-sm font-semibold ${
                  s.key === sizeKey ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <label className="mt-4 flex items-center gap-3 text-sm">
            <span className="text-xs font-bold text-slate-500">Số tem</span>
            <input
              type="number"
              min={1}
              max={20}
              value={copies}
              onChange={(e) => setCopies(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
              className="input-style w-24 py-2"
            />
          </label>

          <div className="mt-5 flex justify-center rounded-2xl bg-slate-50 p-6">
            <div className="origin-center scale-[1.6] shadow-md ring-1 ring-slate-200">{label}</div>
          </div>
          <p className="mt-6 text-center text-xs text-slate-400">Xem trước (phóng to). Quét QR trên tem sẽ mở trang thiết bị.</p>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={!url}
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Printer size={17} />
            In {copies > 1 ? `${copies} tem` : "tem"}
          </button>
        </div>
      </div>

      <div className="hidden print:block">
        {Array.from({ length: copies }, (_, i) => (
          <div key={i} className="label-page">
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}
