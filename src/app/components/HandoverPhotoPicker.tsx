"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent } from "react";
import { Camera, ImagePlus, Loader2, TriangleAlert, X } from "lucide-react";
import {
  HANDOVER_PHOTO_FIELD,
  HANDOVER_PHOTO_JPEG_QUALITY,
  HANDOVER_PHOTO_MAX_BYTES,
  HANDOVER_PHOTO_MAX_DIMENSION,
} from "@/modules/asset/handover-photo.helpers";

// Chọn/chụp ảnh xác nhận bàn giao + NÉN TỰ ĐỘNG ngay trên trình duyệt trước
// khi gửi lên server: ảnh iPhone gốc 2–5 MB (HEIC/JPEG 12–48MP) -> JPEG cạnh
// dài tối đa 1600px, chất lượng 75% (~200–400 KB). IT không phải làm gì thêm.
// Vẽ lại qua <canvas> cũng tự xoay đúng chiều và bỏ toàn bộ EXIF (GPS, thông
// tin máy chụp...). Server vẫn kiểm tra lại (JPEG thật + dung lượng), xem
// handover-photo.service.ts.

type PickedPhoto = { file: File; url: string };

// Ảnh kéo-thả/dán có thể là file bất kỳ — chỉ nhận ảnh. Một số trình duyệt
// để trống file.type với HEIC/HEIF nên xét thêm đuôi file.
function isImageFile(file: File) {
  return file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);
}

async function loadImage(file: File): Promise<{ image: HTMLImageElement; url: string }> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("decode");
  }
  return { image, url };
}

async function compressImage(file: File): Promise<File> {
  const { image, url } = await loadImage(file);

  try {
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error("decode");

    const scale = Math.min(1, HANDOVER_PHOTO_MAX_DIMENSION / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");

    // Nền trắng — ảnh PNG có vùng trong suốt khi xuất JPEG không bị đen.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", HANDOVER_PHOTO_JPEG_QUALITY)
    );

    // Giải phóng bộ nhớ canvas sớm — Safari iOS giới hạn tổng bộ nhớ canvas.
    canvas.width = 0;
    canvas.height = 0;

    if (!blob) throw new Error("encode");

    return new File([blob], `ban-giao-${Date.now()}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function useHandoverPhotoPicker(maxCount: number) {
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Thu hồi object URL của ảnh xem trước khi component bị huỷ.
  const photosRef = useRef<PickedPhoto[]>([]);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => {
    return () => {
      photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.url));
    };
  }, []);

  const addFiles = useCallback(
    async (fileList: FileList | File[] | null) => {
      const all = Array.from(fileList ?? []);
      if (all.length === 0) return;

      setError(null);

      const files = all.filter(isImageFile);
      if (files.length === 0) {
        setError("Chỉ nhận file ảnh (JPG, PNG, HEIC...).");
        return;
      }

      const slots = maxCount - photosRef.current.length;
      if (slots <= 0) {
        setError(`Tối đa ${maxCount} ảnh.`);
        return;
      }

      const accepted = files.slice(0, slots);
      if (files.length > slots) {
        setError(`Chỉ thêm được ${slots} ảnh nữa (tối đa ${maxCount} ảnh) — đã bỏ bớt ảnh thừa.`);
      }

      setBusy(true);
      const added: PickedPhoto[] = [];
      let failed = 0;

      // Nén LẦN LƯỢT từng ảnh (không song song) — tránh tràn bộ nhớ trên
      // iPhone khi chọn nhiều ảnh 48MP cùng lúc.
      for (const file of accepted) {
        try {
          const compressed = await compressImage(file);
          if (compressed.size > HANDOVER_PHOTO_MAX_BYTES) {
            failed++;
            continue;
          }
          added.push({ file: compressed, url: URL.createObjectURL(compressed) });
        } catch {
          failed++;
        }
      }

      const skippedNonImage = all.length - files.length;
      if (failed > 0) {
        setError(
          `Không đọc được ${failed} ảnh — hãy chọn ảnh định dạng JPG/PNG hoặc chụp trực tiếp bằng camera.`
        );
      } else if (skippedNonImage > 0) {
        setError(`Đã bỏ qua ${skippedNonImage} file không phải ảnh.`);
      }

      setPhotos((prev) => [...prev, ...added]);
      setBusy(false);
    },
    [maxCount]
  );

  const remove = useCallback((index: number) => {
    setPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  /** Gắn ảnh đã nén vào FormData trước khi gọi server action. */
  const appendTo = useCallback((formData: FormData) => {
    formData.delete(HANDOVER_PHOTO_FIELD);
    photosRef.current.forEach((photo) =>
      formData.append(HANDOVER_PHOTO_FIELD, photo.file, photo.file.name)
    );
  }, []);

  const showError = useCallback((message: string) => setError(message), []);

  return { photos, busy, error, maxCount, addFiles, remove, appendTo, showError };
}

export type HandoverPhotoPickerState = ReturnType<typeof useHandoverPhotoPicker>;

export default function HandoverPhotoPicker({
  picker,
  label = "Ảnh xác nhận bàn giao",
  hint,
  disabled = false,
}: {
  picker: HandoverPhotoPickerState;
  label?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { photos, busy, error, maxCount, addFiles, remove, showError } = picker;
  const canAddMore = photos.length < maxCount;
  const acceptsInput = canAddMore && !busy && !disabled;

  // Kéo-thả ảnh từ máy tính (Finder/Explorer, desktop, thư mục tải về...)
  // vào khung này. Đếm lớp dragenter/dragleave vì rê qua phần tử con (ảnh
  // xem trước, nút) cũng bắn dragleave — tránh viền nhấp nháy.
  const [dragDepth, setDragDepth] = useState(0);
  const isDragging = dragDepth > 0;

  function hasFiles(event: DragEvent) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragDepth((depth) => depth + 1);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    // Bắt buộc preventDefault thì trình duyệt mới cho thả (không mở ảnh ra tab mới).
    event.preventDefault();
    event.dataTransfer.dropEffect = acceptsInput ? "copy" : "none";
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event)) return;
    setDragDepth((depth) => Math.max(0, depth - 1));
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragDepth(0);
    if (!acceptsInput) return;
    const files = event.dataTransfer.files;
    if (files.length === 0) {
      // Kéo ảnh từ 1 trang web khác thường chỉ mang theo đường link, không
      // có file — không tải hộ (CSP chặn tải ảnh từ site khác).
      showError("Không nhận được file ảnh — hãy lưu ảnh về máy rồi kéo file vào (hoặc copy ảnh rồi dán).");
      return;
    }
    void addFiles(files);
  }

  // Dán ảnh (Ctrl+V / ⌘V) sau khi bấm vào khung — ảnh chụp màn hình, ảnh
  // copy từ Zalo/Telegram/web... Chỉ bắt khi khung đang được focus để trang
  // có nhiều khung chọn ảnh (Ảnh chờ bổ sung) không dán nhầm vào tất cả.
  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) return;
    event.preventDefault();
    if (!acceptsInput) return;
    void addFiles(files);
  }

  return (
    <div
      tabIndex={-1}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPaste={handlePaste}
      className={`relative rounded-xl outline-none transition ${
        isDragging
          ? acceptsInput
            ? "bg-blue-50 ring-2 ring-blue-400 ring-offset-2"
            : "bg-slate-50 ring-2 ring-slate-300 ring-offset-2"
          : ""
      }`}
    >
      <p className="text-xs font-bold text-slate-500">
        {label}{" "}
        <span className="font-medium text-slate-400">
          ({photos.length}/{maxCount})
        </span>
      </p>

      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      {canAddMore && (
        <p className="mt-1 hidden text-xs text-slate-400 sm:block">
          Có thể kéo-thả ảnh vào đây, hoặc bấm vào khung rồi dán (Ctrl+V / ⌘V).
        </p>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        {photos.map((photo, index) => (
          <div
            key={photo.url}
            className="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước từ blob: URL cục bộ, next/image không áp dụng được */}
            <img src={photo.url} alt={`Ảnh ${index + 1}`} className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => remove(index)}
              disabled={disabled}
              aria-label={`Bỏ ảnh ${index + 1}`}
              className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80 disabled:opacity-50"
            >
              <X size={14} />
            </button>
          </div>
        ))}

        {canAddMore && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy || disabled}
            className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-xs font-semibold text-slate-500 transition hover:border-blue-400 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                Đang nén
              </>
            ) : (
              <>
                <Camera size={18} />
                Thêm ảnh
              </>
            )}
          </button>
        )}
      </div>

      {/* Không đặt name — ảnh GỐC (chưa nén) không bao giờ được gửi lên
          server; chỉ ảnh đã nén được gắn vào FormData qua picker.appendTo().
          Không dùng capture="environment" để iPhone cho chọn cả "Chụp ảnh"
          lẫn "Thư viện ảnh" (ảnh đã chụp sẵn trước đó). */}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          void addFiles(files).finally(() => {
            // Reset để chọn lại cùng 1 file vẫn kích hoạt onChange.
            if (inputRef.current) inputRef.current.value = "";
          });
        }}
      />

      {isDragging && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl border-2 border-dashed border-blue-400 bg-white/80 text-sm font-semibold text-blue-600">
          {acceptsInput ? (
            <span className="flex items-center gap-2">
              <ImagePlus size={18} />
              Thả ảnh vào đây
            </span>
          ) : (
            <span className="text-slate-500">
              {canAddMore ? "Đang xử lý ảnh, vui lòng chờ..." : `Đã đủ ${maxCount} ảnh`}
            </span>
          )}
        </div>
      )}

      {error && (
        <div className="mt-1.5 flex items-center gap-2 text-xs font-medium text-rose-600">
          <TriangleAlert size={13} className="shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}
