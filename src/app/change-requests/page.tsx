import Link from "next/link";
import { Check, ClipboardCheck, ImageIcon, TriangleAlert, X } from "lucide-react";
import AppLayout from "../components/AppLayout";
import LocalDateTime from "../components/LocalDateTime";
import ConfirmActionButton from "../components/ConfirmActionButton";
import ReasonConfirmButton from "../purchase-orders/ReasonConfirmButton";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN } from "@/modules/auth/permissions";
import {
  CHANGE_FIELD_LABEL,
  CHANGE_FIELDS,
  parseChangeSet,
  type ChangeSet,
} from "@/modules/asset/change-request.helpers";
import { modelLabelMap } from "@/modules/asset/change-request.service";
import {
  approveChangeRequestAction,
  rejectChangeRequestAction,
} from "../assets/[id]/change-request-actions";

const STATUS_LABEL = {
  PENDING: { label: "Chờ duyệt", cls: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Đã duyệt", cls: "bg-emerald-100 text-emerald-700" },
  REJECTED: { label: "Từ chối", cls: "bg-rose-100 text-rose-700" },
  CANCELLED: { label: "Đã huỷ", cls: "bg-slate-100 text-slate-600" },
} as const;

// Admin duyệt đề xuất sửa thông tin thiết bị do IT gửi (kèm ảnh bằng chứng).
export default async function ChangeRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireRole([ROLE_ADMIN]);
  const { error } = await searchParams;

  const include = {
    asset: { select: { id: true, assetTag: true, serialNumber: true, model: { select: { brand: true, modelName: true } } } },
    photos: { select: { id: true }, orderBy: { id: "asc" as const } },
  };
  const [pending, recent] = await Promise.all([
    prisma.assetChangeRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, include }),
    prisma.assetChangeRequest.findMany({
      where: { status: { not: "PENDING" } },
      orderBy: { reviewedAt: "desc" },
      take: 20,
      include,
    }),
  ]);

  const all = [...pending, ...recent].map((r) => ({ ...r, parsed: parseChangeSet(r.changes) }));
  const modelIds = all.flatMap((r) =>
    [r.parsed.modelId?.from, r.parsed.modelId?.to].filter((v): v is number => typeof v === "number")
  );
  const models = await modelLabelMap(modelIds);
  const show = (field: string, v: string | number | null) =>
    v === null || v === "" ? "(trống)" : field === "modelId" && typeof v === "number" ? models.get(v) ?? `#${v}` : String(v);

  return (
    <AppLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Đề xuất sửa thông tin</h1>
          <p className="mt-1 text-sm text-slate-500">
            IT gửi khi nhập sai S/N, model, cấu hình… Duyệt là áp dụng ngay và ghi vào lịch sử thiết bị.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 p-4 text-sm font-medium text-rose-700 ring-1 ring-rose-100">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        <section>
          <h2 className="mb-3 text-base font-bold text-slate-900">Chờ duyệt ({pending.length})</h2>
          {pending.length === 0 ? (
            <div className="flex items-center gap-3 rounded-3xl bg-white p-6 text-sm text-slate-500 shadow-sm ring-1 ring-slate-100">
              <ClipboardCheck className="text-emerald-500" />
              Không có đề xuất nào đang chờ.
            </div>
          ) : (
            <div className="space-y-4">
              {all
                .filter((r) => r.status === "PENDING")
                .map((r) => (
                  <article key={r.id} className="ui-rise rounded-3xl bg-white p-5 shadow-sm ring-1 ring-amber-100">
                    <RequestHeader r={r} />
                    <DiffTable changes={r.parsed} show={show} />
                    <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
                      <span className="font-bold">Lý do: </span>
                      {r.reason}
                    </p>
                    <Photos ids={r.photos.map((p) => p.id)} />
                    <div className="mt-4 flex flex-wrap justify-end gap-2">
                      <ReasonConfirmButton
                        action={rejectChangeRequestAction}
                        hidden={{ requestId: r.id, returnTo: "/change-requests" }}
                        label="Từ chối"
                        title="Từ chối đề xuất này?"
                        message="IT sẽ thấy lý do từ chối trên trang thiết bị và có thể gửi lại đề xuất mới."
                        confirmLabel="Từ chối"
                        icon={<X size={15} />}
                        reasonPlaceholder="VD: Ảnh không rõ S/N, model đề xuất cũng sai…"
                      />
                      <form action={approveChangeRequestAction}>
                        <input type="hidden" name="requestId" value={r.id} />
                        <input type="hidden" name="returnTo" value="/change-requests" />
                        <ConfirmActionButton
                          label="Duyệt & áp dụng"
                          confirmTitle="Duyệt đề xuất?"
                          confirmMessage="Thông tin thiết bị được cập nhật ngay theo cột Mới và ghi vào lịch sử thiết bị."
                          confirmLabel="Duyệt"
                          icon={<Check size={15} />}
                        />
                      </form>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </section>

        {recent.length > 0 && (
          <section>
            <h2 className="mb-3 text-base font-bold text-slate-900">Đã xử lý gần đây</h2>
            <div className="space-y-3">
              {all
                .filter((r) => r.status !== "PENDING")
                .map((r) => (
                  <details key={r.id} className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
                    <summary className="cursor-pointer list-none">
                      <RequestHeader r={r} compact />
                    </summary>
                    <DiffTable changes={r.parsed} show={show} />
                    <p className="mt-3 text-sm text-slate-600">
                      <span className="font-bold">Lý do: </span>
                      {r.reason}
                    </p>
                    {r.reviewNote && (
                      <p className="mt-1 text-sm text-rose-700">
                        <span className="font-bold">Lý do từ chối: </span>
                        {r.reviewNote}
                      </p>
                    )}
                    <Photos ids={r.photos.map((p) => p.id)} />
                  </details>
                ))}
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  );
}

type Row = {
  id: number;
  status: keyof typeof STATUS_LABEL;
  requestedBy: string;
  createdAt: Date;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  asset: { id: number; assetTag: string; serialNumber: string; model: { brand: string; modelName: string } };
};

function RequestHeader({ r, compact }: { r: Row; compact?: boolean }) {
  const st = STATUS_LABEL[r.status];
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${compact ? "" : "mb-3"}`}>
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${st.cls}`}>{st.label}</span>
      <Link href={`/assets/${r.asset.id}`} className="font-bold text-slate-900 hover:text-teal-700">
        {r.asset.serialNumber}
      </Link>
      <span className="text-sm text-slate-500">
        {r.asset.assetTag} · {r.asset.model.brand} {r.asset.model.modelName}
      </span>
      <span className="ml-auto text-xs text-slate-400">
        {r.requestedBy} · <LocalDateTime value={r.createdAt} mode="datetime" />
        {r.reviewedBy && r.reviewedAt && (
          <>
            {" "}
            → {r.reviewedBy} · <LocalDateTime value={r.reviewedAt} mode="datetime" />
          </>
        )}
      </span>
    </div>
  );
}

function DiffTable({
  changes,
  show,
}: {
  changes: ChangeSet;
  show: (field: string, v: string | number | null) => string;
}) {
  const fields = CHANGE_FIELDS.filter((f) => changes[f]);
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl ring-1 ring-slate-100">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            <th className="px-4 py-2 font-semibold">Thông tin</th>
            <th className="px-4 py-2 font-semibold">Cũ</th>
            <th className="px-4 py-2 font-semibold">Mới</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((f) => (
            <tr key={f} className="border-t border-slate-100">
              <td className="px-4 py-2 font-semibold text-slate-700">{CHANGE_FIELD_LABEL[f]}</td>
              <td className="px-4 py-2 break-all text-rose-600 line-through decoration-rose-300">{show(f, changes[f]!.from)}</td>
              <td className="px-4 py-2 font-bold break-all text-emerald-700">{show(f, changes[f]!.to)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Photos({ ids }: { ids: number[] }) {
  if (ids.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {ids.map((id) => (
        <a
          key={id}
          href={`/change-request-photos/${id}`}
          target="_blank"
          rel="noreferrer"
          className="group relative block h-24 w-24 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200"
          title="Mở ảnh lớn"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/change-request-photos/${id}`} alt="Ảnh bằng chứng" className="h-full w-full object-cover transition group-hover:scale-105" />
          <ImageIcon size={14} className="absolute right-1.5 bottom-1.5 text-white drop-shadow" />
        </a>
      ))}
    </div>
  );
}
