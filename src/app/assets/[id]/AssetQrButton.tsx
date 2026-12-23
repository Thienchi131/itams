"use client";

import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download, Link as LinkIcon, QrCode, X } from "lucide-react";

// Nút "In QR" trên trang chi tiết: mở popup mã QR (link tới trang thiết bị),
// tải ảnh PNG để in hoặc copy link.
export default function AssetQrButton({
  assetId,
  title,
  subtitle,
}: {
  assetId: number;
  title: string;
  subtitle: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const url = typeof window !== "undefined" ? `${window.location.origin}/assets/${assetId}` : "";

  function download() {
    const canvas = wrapRef.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `QR-${title.replace(/[^\w-]+/g, "_")}.png`;
    a.click();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* trình duyệt chặn clipboard — bỏ qua */
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 items-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-slate-800 shadow-sm hover:bg-slate-50"
      >
        <QrCode size={17} />
        In QR
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mã QR thiết bị"
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            className="ui-rise relative w-full max-w-sm rounded-[28px] bg-white p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-4 right-4 rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
              aria-label="Đóng"
            >
              <X size={18} />
            </button>
            <p className="text-xs font-bold tracking-wide text-teal-700 uppercase">Mã QR thiết bị</p>
            <div ref={wrapRef} className="mx-auto mt-4 w-fit rounded-3xl bg-slate-50 p-4">
              <QRCodeCanvas value={url} size={200} marginSize={2} />
            </div>
            <p className="mt-4 text-lg font-extrabold text-slate-900">{title}</p>
            <p className="text-sm text-slate-500">{subtitle} · quét để mở nhanh trang thiết bị</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={copy}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-slate-100 text-sm font-bold text-slate-700 hover:bg-slate-200"
              >
                <LinkIcon size={16} />
                {copied ? "Đã copy" : "Copy link"}
              </button>
              <button
                type="button"
                onClick={download}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-teal-700 text-sm font-bold text-white hover:bg-teal-800"
              >
                <Download size={16} />
                Tải QR
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
