"use client";

import { useActionState, useState } from "react";
import { createPortal } from "react-dom";
import { PackageCheck, TriangleAlert, X } from "lucide-react";
import HandoverPhotoPicker, { useHandoverPhotoPicker } from "@/app/components/HandoverPhotoPicker";
import SubmitButton from "@/app/components/SubmitButton";
import { receivePurchaseOrderAction, type PurchaseFormState } from "./actions";

const BILL_MAX_PHOTOS = 5;

/**
 * Nút "Nhận hàng" — mở cửa sổ BẮT BUỘC chụp/tải ảnh bill (hoá đơn) rồi mới
 * xác nhận. Ảnh nén tự động như ảnh bàn giao; chọn từ máy, chụp camera,
 * kéo-thả hoặc dán (Ctrl+V) đều được. Dùng ở danh sách phiếu và trang chi tiết.
 */
export default function ReceiveOrderButton({
  orderId,
  orderNo,
  returnTo,
  compact = false,
}: {
  orderId: number;
  orderNo: string;
  returnTo?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const picker = useHandoverPhotoPicker(BILL_MAX_PHOTOS);
  const [state, formAction, isPending] = useActionState<PurchaseFormState, FormData>(
    receivePurchaseOrderAction,
    null
  );
  const noPhoto = picker.photos.length === 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-blue-200 px-3 py-2 font-semibold text-blue-600 transition hover:bg-blue-50"
      >
        <PackageCheck size={compact ? 15 : 16} />
        {compact ? "Nhận hàng" : "Đã nhận hàng"}
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center whitespace-normal bg-black/40 px-4 py-6 text-left backdrop-blur-sm">
            <form
              action={(formData) => {
                picker.appendTo(formData);
                formAction(formData);
              }}
              className="max-h-full w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
            >
              <input type="hidden" name="orderId" value={orderId} />
              {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}

              <div className="mb-3 flex items-start justify-between gap-3">
                <h3 className="text-lg font-bold text-slate-900">Xác nhận hàng phiếu {orderNo} đã về</h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  disabled={isPending}
                  aria-label="Đóng"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="mb-4 text-sm leading-6 text-slate-600">
                Chụp hoặc tải lên ảnh bill / hoá đơn của đơn hàng (bắt buộc). Sau khi xác nhận, IT các kho
                nhận sẽ thấy hàng để nhập S/N (thiết bị) / xác nhận số lượng (vật tư); phiếu không sửa được
                nữa trừ khi kho báo sai lệch.
              </p>

              <HandoverPhotoPicker
                picker={picker}
                label="Ảnh bill / hoá đơn"
                hint="Tối đa 5 ảnh — chụp bằng camera, chọn từ máy, kéo-thả hoặc dán (Ctrl+V). Ảnh được nén tự động."
                disabled={isPending}
              />

              {state?.error && (
                <p className="mt-3 flex items-start gap-1.5 text-sm font-medium text-rose-600">
                  <TriangleAlert size={15} className="mt-0.5 shrink-0" />
                  {state.error}
                </p>
              )}

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  disabled={isPending}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Đóng
                </button>
                <SubmitButton
                  pending={isPending}
                  pendingText="Đang xác nhận..."
                  disabled={noPhoto || picker.busy}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Đã nhận hàng
                </SubmitButton>
              </div>
            </form>
          </div>,
          document.body
        )}
    </>
  );
}
