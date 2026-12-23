"use client";

import { useState } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";

export type RejectedTransferBannerItem = {
  id: number;
  assetId: number;
  assetTag: string;
  rejectingWarehouseLabel: string | null;
};

// Banner "to" (giống banner "Xác nhận ngay" của kho đích) nhắc IT kho NGUỒN
// biết có thiết bị vừa bị từ chối và trả về kho mình — user phản hồi rằng
// chỉ có trong chuông thông báo là dễ bỏ sót, cần 1 banner nổi bật hơn. Màu
// amber để phân biệt với banner rose (sửa chữa quá hạn) và violet (chờ xác
// nhận nhập kho) — 3 banner có thể cùng hiện song song, không loại trừ
// nhau.
//
// Đây là 1 CLIENT COMPONENT (khác 2 banner còn lại, vốn thuần server) vì
// cần nút "Đã xem" để tự ẩn ngay lập tức (optimistic — không chờ mạng) và
// gọi API đánh dấu đã đọc CÙNG cơ chế với chuông thông báo
// (/api/notifications/mark-read) — bấm "Đã xem" ở đây cũng coi như đã đọc
// chuông, tránh lệch trạng thái "đã đọc" giữa 2 nơi.
export default function RejectedTransferBanner({
  items,
}: {
  items: RejectedTransferBannerItem[];
}) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || items.length === 0) return null;

  const shown = items.slice(0, 3);
  const extraCount = items.length - shown.length;

  async function handleDismiss() {
    // Ẩn ngay trên UI trước, không chờ request — nếu request lỗi mạng thì
    // lần load trang sau banner vẫn hiện lại (an toàn, không mất thông báo
    // thật), nhưng trải nghiệm bấm "Đã xem" luôn mượt, không bị khựng.
    setDismissed(true);
    try {
      await fetch("/api/notifications/mark-read", { method: "POST" });
    } catch (error) {
      console.error("DISMISS_REJECTED_TRANSFER_BANNER_ERROR:", error);
    }
  }

  return (
    <div className="ui-rise mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-3.5 py-3 ring-1 ring-inset ring-amber-100 sm:mx-5">
      <div className="flex items-center gap-3 text-amber-800">
        <span className="ui-pulse flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white"><RotateCcw size={18} /></span>

        <p className="text-sm font-semibold">
          Có {items.length} thiết bị bị kho đích từ chối nhận, đã được trả về
          kho bạn:{" "}
          {shown.map((item, index) => (
            <span key={item.id}>
              <Link
                href={`/assets/${item.assetId}`}
                className="underline decoration-amber-400 underline-offset-2 hover:text-amber-900"
              >
                {item.assetTag}
              </Link>
              {item.rejectingWarehouseLabel ? ` (từ ${item.rejectingWarehouseLabel})` : ""}
              {index < shown.length - 1 ? ", " : ""}
            </span>
          ))}
          {extraCount > 0 ? ` và ${extraCount} thiết bị khác` : ""}.
        </p>
      </div>

      <button
        type="button"
        onClick={handleDismiss}
        className="inline-flex min-h-9 shrink-0 items-center rounded-xl bg-amber-600 px-3.5 text-[13px] font-bold text-white hover:bg-amber-700"
      >
        Đã xem
      </button>
    </div>
  );
}
