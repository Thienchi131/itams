import AppLayout from "../../components/AppLayout";
import Link from "next/link";
import { getAssetById } from "@/modules/asset/asset.service";
import { truncateSerial } from "@/lib/format";
import LocalDateTime from "../../components/LocalDateTime";
import { warrantyDaysLeft } from "@/lib/warranty";
import { depreciationLifeMonths, monthsElapsed, remainingValue } from "@/lib/depreciation";
import { formatMoney } from "@/modules/purchase/purchase-order.helpers";
import {
  getAssetStatusLabel,
  getHistoryActionLabel,
  ASSIGNMENT_TYPE_LABEL,
} from "@/modules/asset/asset.helpers";
import { getEmployees } from "@/modules/employee/employee.service";
import { requireLogin } from "@/modules/auth/auth.service";
import { canAccessMenu, canEditData, ROLE_ADMIN } from "@/modules/auth/permissions";
import { notFound } from "next/navigation";
import ReturnAssetModal from "./ReturnAssetModal";
import { defaultReturnWarehouseId } from "@/modules/warehouse/return-destination";
import CompleteRepairForm from "./CompleteRepairForm";
import DeleteAssetModal from "./DeleteAssetModal";
import AssetQrButton from "./AssetQrButton";
import QuickActions, { type QuickAction } from "./QuickActions";
import { cancelChangeRequestAction } from "./change-request-actions";
import AssetHandoverText from "./AssetHandoverText";
import StatusBadge from "../../components/StatusBadge";
import AssignAssetForm from "./AssignAssetForm";
import SendToRepairModal from "./SendToRepairModal";
import TransferWarehouseForm from "./TransferWarehouseForm";
import HandoverPhotosBlock from "./HandoverPhotosBlock";
import { getHandoverPhotoStatus } from "@/modules/asset/handover-photo.helpers";
import ConfirmTransferButton from "../transfers/ConfirmTransferButton";
import RejectTransferModal from "../transfers/RejectTransferModal";
import { prisma } from "@/lib/prisma";
import { getAssetFieldProfile } from "@/lib/asset-field-profile";
import {
  ArrowLeft,
  FilePen,
  ArrowRight,
  ArrowLeftRight,
  Ban,
  Laptop,
  Printer,
  Pencil,
  UserRound,
  FileText,
  Download,
  Truck,
  CheckCircle2,
  Wrench,
  TriangleAlert,
} from "lucide-react";

// Tính năng QR Code thiết bị tạm thời chưa cần dùng — ẩn đi (không xoá code)
// để bật lại nhanh sau này chỉ bằng cách đổi lại true, không cần viết lại.

export default async function AssetDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  // "returnTo" là URL đầy đủ của trang danh sách (kèm trang + filter) lúc
  // bấm "Xem" ở /assets — dùng cho nút "Quay lại" bên dưới VÀ được truyền
  // tiếp xuống mọi form thao tác (bàn giao/thu hồi/luân chuyển kho/...) để
  // các action đó redirect NGƯỢC LẠI đúng trang này (kèm returnTo) sau khi
  // xong, thay vì rơi về "/assets/{id}" trơn rồi mất luôn ngữ cảnh khi bấm
  // "Quay lại" lần tiếp theo. Chỉ chấp nhận giá trị bắt đầu bằng "/assets"
  // (chặn open-redirect nếu ai đó chỉnh tay query string thành domain khác).
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { id } = await params;
  const { returnTo: returnToParam } = await searchParams;
  const backHref =
    returnToParam && (returnToParam.startsWith("/assets") || returnToParam === "/scan")
      ? returnToParam
      : "/assets";

  const currentUser = await requireLogin();
  if (!Number.isInteger(Number(id)) || Number(id) <= 0) notFound();
  const asset = await getAssetById(Number(id));
  // Lưu ý: KHÔNG lọc employees theo warehouseId ở đây — Employee không có kho
  // riêng, filter theo kho hiện chỉ dựa vào "đang giữ asset nào ở kho đó"
  // (dùng cho trang danh sách nhân viên). Nếu áp filter đó vào đây sẽ làm
  // biến mất những nhân viên mới, chưa từng được cấp thiết bị nào — đúng lúc
  // họ cần được bàn giao thiết bị đầu tiên. Nên vẫn cho chọn từ toàn bộ
  // employees.
  const employees = await getEmployees();

  // Toàn bộ danh sách kho — dùng để chọn kho đích khi luân chuyển, và để
  // hiển thị tên kho trong Timeline (fromWarehouseId/toWarehouseId chỉ lưu
  // ID, không có relation object sẵn).
  const warehouses = await prisma.warehouse.findMany({ orderBy: { code: "asc" } });

  // Kho được phép chọn khi THU HỒI (ô "Nhập về kho" chỉ hiện nếu >= 2 kho).
  const returnWarehouseOptions = warehouses
    .filter(
      (w) => !currentUser.regionWarehouseIds || currentUser.regionWarehouseIds.includes(w.id)
    )
    .map((w) => ({ id: w.id, code: w.code, name: w.name }));

  if (!asset) notFound();

  // Tài khoản bị gán Region chỉ được xem asset thuộc 1 trong các kho của
  // Region đó — HOẶC đang có lượt luân chuyển đến 1 trong các kho đó (thiết
  // bị IN_TRANSIT vẫn giữ warehouseId = kho NGUỒN cho tới khi được xác
  // nhận, nên nếu chỉ so khớp warehouseId, IT phụ trách kho ĐÍCH sẽ không
  // bao giờ mở được trang này để bấm Xác nhận/Từ chối — phải cho phép thêm
  // theo pendingTransferToWarehouseId).
  const inScopeByCurrentWarehouse =
    asset.warehouseId !== null &&
    (!currentUser.regionWarehouseIds ||
      currentUser.regionWarehouseIds.includes(asset.warehouseId));
  const inScopeByPendingTransfer =
    asset.pendingTransferToWarehouseId !== null &&
    (!currentUser.regionWarehouseIds ||
      currentUser.regionWarehouseIds.includes(asset.pendingTransferToWarehouseId));

  if (!inScopeByCurrentWarehouse && !inScopeByPendingTransfer) {
    notFound();
  }

  const warranty = asset.warranties[0];
  // Nguồn: phiếu order đã sinh ra thiết bị này (nhập qua Hàng về kho).
  const sourceItem = await prisma.stockInItem.findFirst({
    where: { assetId: asset.id, stockInSlip: { purchaseOrderLineId: { not: null } } },
    orderBy: { id: "desc" },
    select: {
      stockInSlip: {
        select: {
          purchaseOrderLine: {
            select: {
              unitPrice: true,
              purchaseOrder: { select: { id: true, orderNo: true, currency: true, receivedAt: true, orderedAt: true } },
            },
          },
        },
      },
    },
  });
  const sourceOrder = sourceItem?.stockInSlip.purchaseOrderLine?.purchaseOrder ?? null;
  const canSeeOrders = canAccessMenu(currentUser.role.name, "purchaseOrders");
  // Khấu hao còn lại — hiện cho MỌI role (theo yêu cầu, kể cả giá mua).
  // Riêng trang phiếu order / ảnh bill vẫn chỉ Admin + Thu mua.
  const sourceLine = sourceItem?.stockInSlip.purchaseOrderLine ?? null;
  const buyPrice = sourceLine?.unitPrice ? Number(sourceLine.unitPrice) : null;
  const buyDate = sourceOrder?.receivedAt ?? sourceOrder?.orderedAt ?? null;
  const lifeMonths = depreciationLifeMonths(asset.model.category?.name, asset.model.brand);
  const usedMonths = buyDate ? monthsElapsed(buyDate, new Date()) : null;
  const depreciation =
    buyPrice && buyPrice > 0 && buyDate && usedMonths !== null
      ? {
          price: buyPrice,
          currency: sourceOrder?.currency ?? "",
          buyDate,
          used: usedMonths,
          left: Math.max(0, lifeMonths - usedMonths),
          value: remainingValue(buyPrice, lifeMonths, usedMonths),
        }
      : null;
  // Đề xuất sửa thông tin gần nhất (chờ duyệt / bị từ chối) để hiện nhãn.
  const latestChange = await prisma.assetChangeRequest.findFirst({
    where: { assetId: asset.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, requestedBy: true, requestedById: true, createdAt: true, reviewNote: true, reviewedBy: true },
  });
  const pendingChange = latestChange?.status === "PENDING" ? latestChange : null;
  const rejectedChange = latestChange?.status === "REJECTED" ? latestChange : null;
  const warrantyLeft = warrantyDaysLeft(warranty?.endDate ?? null);
  const canManageAsset = canEditData(currentUser.role.name);
  // Trang "Chỉnh sửa thiết bị" (Asset Tag/Serial/Model/cấu hình...) giờ CHỈ
  // Admin được vào — IT vẫn dùng được các thao tác nhanh khác (bàn giao/thu
  // hồi/chuyển kho, xem ở canManageAsset) như trước, chỉ riêng link "Chỉnh
  // sửa" này bị ẩn khỏi IT để tránh họ bấm vào rồi bị chặn ở trang sau.
  const isAdmin = currentUser.role.name === ROLE_ADMIN;

  const deviceName = `${asset.model.brand} ${asset.model.modelName}`;
  const statusLabel = getAssetStatusLabel(asset.status);
  // Field nào hiện trong panel "Cấu hình" tuỳ theo loại thiết bị — iPhone/
  // iPad không cần RAM/GPU, YubiKey/Wacom/Router... không cần specs máy
  // tính, "Màn hình" (rời) chỉ cần đúng field Màn hình. Xem asset-field-profile.ts.
  const fieldProfile = getAssetFieldProfile(asset.model.category?.name);
  const warehouseLabel = asset.warehouse
    ? `${asset.warehouse.code} - ${asset.warehouse.name}`
    : "-";

  // Số ngày còn lại tới hạn (âm = đã quá hạn) — chỉ có ý nghĩa khi đang
  // ASSIGNED và assignmentDueAt có giá trị (LOAN/WARRANTY_HOLD). PERMANENT
  // hoặc dữ liệu cũ trước khi có tính năng này sẽ là null, không hiện badge.
  const assignmentDaysRemaining = asset.assignmentDueAt
    ? Math.ceil(
        (asset.assignmentDueAt.getTime() - new Date().getTime()) / (24 * 60 * 60 * 1000)
      )
    : null;

  const accessoryText =
    asset.accessories.length > 0
      ? asset.accessories
          .map((item) => `• ${item.name} x${item.quantity}`)
          .join("\n")
      : "• Không có";

  // Không tính giờ ở đây (server) vì user bấm Copy có thể ở múi giờ khác VPS
  // — để lại placeholder, AssetHandoverText.tsx sẽ điền đúng giờ thiết bị
  // của user vào đúng lúc bấm copy.
  const currentDate = "{{NOW}}";

  const handoverText = `📦 BÀN GIAO THIẾT BỊ

👤 Người nhận: ${asset.currentEmployee?.fullName ?? "Chưa bàn giao"}

💻 ${deviceName}
🏷 ${asset.assetTag}
🔖 ${asset.serialNumber}

🎒 Phụ kiện:
${accessoryText}

⭐ Tình trạng: ${asset.condition ?? "Good"}
📅 Ngày: ${currentDate}

Vui lòng kiểm tra thiết bị trước khi xác nhận.`;

  // "Thu hồi từ" phải lấy tên người TỪNG giữ thiết bị trước khi thu hồi, chứ
  // không phải asset.currentEmployee — vì returnAssetAction() đã xoá
  // currentEmployeeId (set null) ngay khi thu hồi xong, nên tại thời điểm
  // trang này hiển thị nút "Copy biên bản thu hồi" (status đã là IN_STOCK),
  // asset.currentEmployee luôn là null, khiến biên bản luôn hiện "-". Lấy lại
  // đúng người đó từ dòng lịch sử "Thu hồi" gần nhất (fromEmployeeId).
  const lastReturnHistory = asset.histories.find(
    (h) => h.action === "RETURN"
  );

  // Ảnh xác nhận bàn giao ở Timeline: lượt bàn giao tạo SAU khi có tính năng
  // (có photoDueAt) luôn bổ sung được. Lượt bàn giao cũ chỉ cho bổ sung nếu
  // đó là lượt bàn giao hiện hành (thiết bị vẫn đang ở đúng người nhận) —
  // tránh hiện nút "Bổ sung ảnh" trên mọi dòng bàn giao lịch sử.
  const latestTransferHistory = asset.histories.find((h) => h.action === "TRANSFER");
  const photoStatusNow = new Date();
  const lastReturnedFromEmployee = lastReturnHistory
    ? employees.find((e) => e.id === lastReturnHistory.fromEmployeeId)
    : undefined;

  const returnText = `📥 THU HỒI THIẾT BỊ

👤 Thu hồi từ: ${lastReturnedFromEmployee?.fullName ?? "-"}

💻 ${deviceName}
🏷 ${asset.assetTag}
🔖 ${asset.serialNumber}

🎒 Phụ kiện:
${accessoryText}

📦 Kho: ${warehouseLabel}
📅 Ngày: ${currentDate}

Thiết bị đã được tiếp nhận về kho.`;

  // Vòng % bảo hành còn lại (theo tổng thời hạn start -> end).
  const warrantyPercent = (() => {
    if (!warranty?.startDate || !warranty.endDate || warrantyLeft === null) return null;
    const total = Math.round((warranty.endDate.getTime() - warranty.startDate.getTime()) / 86_400_000);
    if (total <= 0) return warrantyLeft >= 0 ? 100 : 0;
    return Math.max(0, Math.min(100, Math.round((warrantyLeft / total) * 100)));
  })();

  // Thao tác nhanh theo trạng thái — giữ đúng quy tắc cũ:
  // Trong kho: bàn giao / bảo hành-hư-thanh lý; Đã cấp phát: thu hồi;
  // Bảo trì: hoàn tất; luân chuyển cho mọi trạng thái trừ đang luân chuyển.
  const quickActions: QuickAction[] = [];
  if (asset.status === "IN_STOCK") {
    quickActions.push({
      key: "assign",
      title: "Bàn giao thiết bị",
      desc: "Cấp cho nhân viên: chính thức, tạm thời, cấp test…",
      icon: <UserRound />,
      tone: "mint",
      content: <AssignAssetForm assetId={asset.id} employees={employees} accessories={asset.accessories} returnTo={backHref} />,
    });
    quickActions.push({
      key: "repair",
      title: "Bảo hành / Hư hỏng / Thanh lý",
      desc: "Đưa thiết bị ra khỏi kho hoạt động",
      icon: <Wrench />,
      tone: "amber",
      content: (
        <div className="mt-3">
          <SendToRepairModal assetId={asset.id} returnTo={backHref} />
        </div>
      ),
    });
  }
  if (asset.status === "ASSIGNED") {
    quickActions.push({
      key: "return",
      title: "Thu hồi thiết bị",
      desc: "Thu hồi từ nhân viên, có thể gửi sửa luôn",
      icon: <Download />,
      tone: "sky",
      content: (
        <div className="mt-3">
          <ReturnAssetModal
            assetId={asset.id}
            returnTo={backHref}
            warehouseOptions={returnWarehouseOptions}
            defaultWarehouseId={defaultReturnWarehouseId(returnWarehouseOptions, currentUser.warehouseId, asset.warehouseId)}
          />
        </div>
      ),
    });
  }
  if (asset.status === "REPAIR") {
    quickActions.push({
      key: "complete",
      title: "Hoàn tất sửa chữa",
      desc: "Nhận máy về kho, ghi kết quả sửa",
      icon: <CheckCircle2 />,
      tone: "mint",
      content: <CompleteRepairForm assetId={asset.id} returnTo={backHref} />,
    });
  }
  if (asset.status !== "IN_TRANSIT") {
    quickActions.push({
      key: "transfer",
      title: "Luân chuyển kho",
      desc: "Chuyển sang kho khác, chờ kho nhận xác nhận",
      icon: <Truck />,
      tone: "violet",
      content: (
        <TransferWarehouseForm assetId={asset.id} currentWarehouseId={asset.warehouseId} warehouses={warehouses} returnTo={backHref} />
      ),
    });
  }
  if (asset.status === "ASSIGNED" || asset.status === "IN_STOCK") {
    const isHandover = asset.status === "ASSIGNED";
    quickActions.push({
      key: "copy",
      title: isHandover ? "Copy biên bản bàn giao" : "Copy biên bản thu hồi",
      desc: "Sao chép nội dung biên bản để gửi",
      icon: <FileText />,
      tone: "slate",
      content: (
        <div className="mt-3 grid">
          <AssetHandoverText
            title={isHandover ? "📦 Copy biên bản bàn giao" : "📥 Copy biên bản thu hồi"}
            text={isHandover ? handoverText : returnText}
          />
        </div>
      ),
    });
  }

  return (
    <AppLayout>
      <div className="space-y-5">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-800"
        >
          <ArrowLeft size={16} />
          Danh sách thiết bị
        </Link>

        {/* HERO — S/N to, asset tag mờ, model + nguồn phiếu order */}
        <section className="ui-rise flex flex-wrap items-center gap-5 rounded-3xl bg-gradient-to-br from-sky-50 via-indigo-50/70 to-pink-50 p-5 ring-1 ring-white sm:p-6">
          <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-3xl bg-white text-sky-600 shadow-sm">
            <Laptop size={36} />
          </div>
          <div className="min-w-0 flex-1">
            <StatusBadge status={asset.status} />
            <h1 className="mt-2 text-[28px] leading-tight font-extrabold tracking-tight break-all text-slate-900">
              {asset.serialNumber ?? asset.assetTag}
              <span className="ml-2 text-base font-semibold text-slate-400">· {asset.assetTag}</span>
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {deviceName}
              {sourceOrder && (
                <>
                  {" · Nguồn: "}
                  {canSeeOrders ? (
                    <Link href={`/purchase-orders/${sourceOrder.id}`} className="font-bold text-teal-700 hover:underline">
                      {sourceOrder.orderNo}
                    </Link>
                  ) : (
                    <span className="font-bold text-slate-700">{sourceOrder.orderNo}</span>
                  )}
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <AssetQrButton
              assetId={asset.id}
              title={`${asset.serialNumber ?? asset.assetTag} · ${asset.assetTag}`}
              subtitle={deviceName}
            />
            <a
              href={`/assets/${asset.id}/label`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-slate-800 shadow-sm hover:bg-slate-50"
            >
              <Printer size={17} />
              In tem
            </a>
            {canManageAsset && !isAdmin && !pendingChange && (
              <Link
                href={`/assets/${asset.id}/change-request`}
                className="inline-flex min-h-10 items-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-amber-700 shadow-sm hover:bg-amber-50"
              >
                <FilePen size={17} />
                Đề xuất sửa
              </Link>
            )}
            {isAdmin && (
              <Link
                href={`/assets/${asset.id}/edit?returnTo=${encodeURIComponent(backHref)}`}
                className="inline-flex min-h-10 items-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-slate-800 shadow-sm hover:bg-slate-50"
              >
                <Pencil size={17} />
                Sửa
              </Link>
            )}
          </div>
        </section>

        {pendingChange && (
          <section className="flex flex-wrap items-center gap-3 rounded-3xl bg-amber-50 px-5 py-4 ring-1 ring-amber-200">
            <span className="ui-pulse flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white [--ui-pulse:rgb(245_158_11/.25)]">
              <FilePen size={17} />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-bold text-amber-900">Đang chờ Admin duyệt đề xuất sửa thông tin</p>
              <p className="text-amber-800">
                {pendingChange.requestedBy} gửi lúc <LocalDateTime value={pendingChange.createdAt} mode="datetime" />. Thông tin
                bên dưới là bản hiện tại, chưa đổi.
              </p>
            </div>
            {isAdmin ? (
              <Link href="/change-requests" className="rounded-2xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700">
                Xem & duyệt →
              </Link>
            ) : (
              pendingChange.requestedById === currentUser.id && (
                <form action={cancelChangeRequestAction}>
                  <input type="hidden" name="requestId" value={pendingChange.id} />
                  <button type="submit" className="rounded-2xl bg-white px-4 py-2 text-sm font-bold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100">
                    Huỷ đề xuất
                  </button>
                </form>
              )
            )}
          </section>
        )}
        {rejectedChange && canManageAsset && (
          <section className="flex flex-wrap items-center gap-3 rounded-3xl bg-rose-50 px-5 py-4 text-sm ring-1 ring-rose-100">
            <TriangleAlert size={18} className="shrink-0 text-rose-600" />
            <p className="min-w-0 flex-1 text-rose-800">
              <strong>Đề xuất sửa gần nhất bị từ chối</strong>
              {rejectedChange.reviewedBy && <> bởi {rejectedChange.reviewedBy}</>}
              {rejectedChange.reviewNote && <> — “{rejectedChange.reviewNote}”</>}
            </p>
            {!isAdmin && (
              <Link href={`/assets/${asset.id}/change-request`} className="font-bold text-rose-700 hover:underline">
                Gửi lại đề xuất →
              </Link>
            )}
          </section>
        )}

        {/* 6 Ô THÔNG TIN NHANH */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Tile label="Loại thiết bị" value={asset.model.category.name} />
          <Tile label="Brand / Model" value={deviceName} />
          <Tile label="Serial Number" value={truncateSerial(asset.serialNumber) ?? "-"} title={asset.serialNumber ?? undefined} />
          <Tile
            tone="sky"
            label="Người dùng"
            value={asset.status === "ASSIGNED" ? asset.currentEmployee?.fullName ?? "-" : "—"}
            sub={
              asset.status === "ASSIGNED" && (asset.assignmentType || assignmentDaysRemaining !== null) ? (
                <span className="mt-1 flex flex-wrap gap-1">
                  {asset.assignmentType && (
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                      {ASSIGNMENT_TYPE_LABEL[asset.assignmentType]}
                    </span>
                  )}
                  {assignmentDaysRemaining !== null && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        assignmentDaysRemaining < 0
                          ? "bg-rose-100 text-rose-700"
                          : assignmentDaysRemaining <= 7
                            ? "bg-amber-100 text-amber-700"
                            : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      <TriangleAlert size={11} />
                      {assignmentDaysRemaining < 0
                        ? `Quá hạn ${Math.abs(assignmentDaysRemaining)} ngày`
                        : `Còn ${assignmentDaysRemaining} ngày`}
                    </span>
                  )}
                </span>
              ) : null
            }
          />
          <Tile tone="mint" label="Kho" value={warehouseLabel} />
          <Tile tone="peach" label="Ngày nhập kho" value={<LocalDateTime value={asset.createdAt} />} />
        </section>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-5">
            {canManageAsset && (
              <section className="ui-rise rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
                <h2 className="mb-3 text-base font-bold text-slate-900">Thao tác nhanh</h2>
                <QuickActions actions={quickActions} />

                {/* Đang luân chuyển: hiện rõ từ đâu -> đâu; nút Xác nhận/Từ chối
                    chỉ cho người thuộc kho ĐÍCH. */}
                {asset.status === "IN_TRANSIT" && (
                  <div className="mt-3 rounded-2xl bg-violet-50 p-4 text-sm text-violet-900 ring-1 ring-violet-100">
                    <p>
                      Từ <strong>{asset.warehouse ? `${asset.warehouse.code} - ${asset.warehouse.name}` : "-"}</strong> →{" "}
                      <strong>
                        {asset.pendingTransferToWarehouse
                          ? `${asset.pendingTransferToWarehouse.code} - ${asset.pendingTransferToWarehouse.name}`
                          : "-"}
                      </strong>
                      {" · "}Người gửi: {asset.pendingTransferBy ?? "-"}
                      {asset.pendingTransferNote && <> · Ghi chú: “{asset.pendingTransferNote}”</>}
                    </p>
                    {inScopeByPendingTransfer ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <RejectTransferModal assetId={asset.id} assetTag={asset.assetTag} returnTo={backHref} />
                        <ConfirmTransferButton
                          assetId={asset.id}
                          assetTag={asset.assetTag}
                          toWarehouseLabel={
                            asset.pendingTransferToWarehouse
                              ? `${asset.pendingTransferToWarehouse.code} - ${asset.pendingTransferToWarehouse.name}`
                              : "kho đích"
                          }
                          returnTo={backHref}
                        />
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-violet-700">IT kho nhận bấm Xác nhận hoặc Từ chối.</p>
                    )}
                  </div>
                )}
              </section>
            )}

            <section className="ui-rise flex flex-1 flex-col rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
              <h2 className="mb-3 text-base font-bold text-slate-900">Thông tin thiết bị</h2>
              <div className="grid gap-x-8 gap-y-5 md:grid-cols-3">
                <InfoGroup title="Định danh" tone="text-sky-700">
                  <KV label="Asset tag" value={asset.assetTag} />
                  <KV label="Serial Number" value={truncateSerial(asset.serialNumber) ?? "-"} title={asset.serialNumber ?? undefined} />
                  <KV label="Loại thiết bị" value={asset.model.category.name} />
                  <KV label="Brand / Model" value={deviceName} />
                  <KV label="Trạng thái" value={statusLabel} />
                </InfoGroup>
                <InfoGroup title="Cấu hình" tone="text-violet-700">
                  {fieldProfile.showCpu && (
                    <KV label={fieldProfile.cpuLabel} value={asset.actualCpu ?? asset.model.defaultCpu ?? "-"} />
                  )}
                  {fieldProfile.showRam && <KV label="RAM" value={asset.actualRam ?? asset.model.defaultRam ?? "-"} />}
                  {fieldProfile.showStorage && (
                    <KV label={fieldProfile.storageLabel} value={asset.actualStorage ?? asset.model.defaultStorage ?? "-"} />
                  )}
                  {fieldProfile.showScreen && (
                    <KV label="Màn hình" value={asset.actualScreen ?? asset.model.defaultScreen ?? "-"} />
                  )}
                  {fieldProfile.showGpu && <KV label="GPU" value={asset.actualGpu ?? asset.model.defaultGpu ?? "-"} />}
                  {!fieldProfile.showCpu && !fieldProfile.showRam && !fieldProfile.showStorage && !fieldProfile.showScreen && !fieldProfile.showGpu && (
                    <p className="text-sm text-slate-400">Loại thiết bị này không có thông số cấu hình.</p>
                  )}
                </InfoGroup>
                <InfoGroup title="Kho & tình trạng" tone="text-emerald-700">
                  <KV label="Kho" value={warehouseLabel} />
                  <KV label="Ngày nhập kho" value={<LocalDateTime value={asset.createdAt} />} />
                  {fieldProfile.showColor && <KV label="Màu sắc" value={asset.color ?? "-"} />}
                  <KV label="Tình trạng" value={asset.condition ?? "-"} />
                  <KV label="Ghi chú" value={asset.note ?? "-"} />
                </InfoGroup>
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <span className="mr-1 text-xs font-bold text-amber-700">Phụ kiện đi kèm</span>
                {asset.accessories.length === 0 ? (
                  <span className="text-sm text-slate-400">Không có phụ kiện</span>
                ) : (
                  asset.accessories.map((item) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800"
                    >
                      <CheckCircle2 size={15} className="text-emerald-500" />
                      {item.name}
                      {item.quantity > 1 && <span className="text-xs font-bold">x{item.quantity}</span>}
                    </span>
                  ))
                )}
              </div>
            </section>
          </div>

          <div className="flex flex-col gap-5">
            <section className="ui-rise rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
              <div className="mb-3 flex items-center gap-3">
                <WarrantyRing percent={warrantyPercent} />
                <div>
                  <h2 className="text-base font-bold text-slate-900">Bảo hành</h2>
                  {!warranty ? (
                    <span className="text-xs text-slate-400">Chưa có thông tin</span>
                  ) : warrantyLeft === null ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">Chưa rõ thời hạn</span>
                  ) : warrantyLeft >= 0 ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                      Còn hiệu lực · {warrantyLeft >= 60 ? `${Math.floor(warrantyLeft / 30)} tháng` : `${warrantyLeft} ngày`}
                    </span>
                  ) : (
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">Hết bảo hành</span>
                  )}
                </div>
              </div>
              {warranty && (
                <div>
                  <KV label="Nhà bảo hành" value={warranty.provider ?? "-"} />
                  <KV
                    label="Thời hạn"
                    value={
                      <>
                        {warranty.startDate ? <LocalDateTime value={warranty.startDate} /> : "-"} →{" "}
                        {warranty.endDate ? <LocalDateTime value={warranty.endDate} /> : "-"}
                      </>
                    }
                  />
                  <KV label="Ghi chú" value={warranty.note ?? "-"} />
                </div>
              )}
            </section>

            <section className="ui-rise flex flex-1 flex-col rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">Khấu hao còn lại</h2>
                <span
                  className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700"
                  title="Thời gian khấu hao theo quy định công ty cho loại thiết bị này"
                >
                  {lifeMonths} tháng
                </span>
              </div>
              {depreciation ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-2xl font-extrabold tracking-tight text-slate-900">
                      {formatMoney(depreciation.value)}{" "}
                      <span className="text-sm font-semibold text-slate-400">{depreciation.currency}</span>
                    </p>
                    <span className="text-xs font-bold text-violet-700">
                      còn {Math.round((depreciation.left / lifeMonths) * 100)}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-violet-50">
                    <div
                      className="ui-grow h-full rounded-full bg-violet-400"
                      style={{ width: `${Math.round((depreciation.left / lifeMonths) * 100)}%` }}
                    />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <MiniStat label="Ngày mua" value={<LocalDateTime value={depreciation.buyDate} />} />
                    <MiniStat label="Đã dùng" value={`${depreciation.used}/${lifeMonths} th`} />
                  </div>
                  <p className="mt-auto pt-3 text-[11px] text-slate-400">
                    ({formatMoney(depreciation.price)} / {lifeMonths}) × ({lifeMonths} − {Math.min(depreciation.used, lifeMonths)})
                  </p>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center rounded-3xl bg-gradient-to-br from-violet-50 via-pink-50/60 to-amber-50 px-4 py-6 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/mascot-chicken-sm.png" alt="" className="ui-hover h-24 w-24 object-contain drop-shadow-[0_8px_10px_rgb(109_40_217/0.15)]" />
                  <p className="mt-3 text-sm font-bold text-slate-800">Máy này chưa có giá mua</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Nên chưa tính được khấu hao. Bạn nhắn ITP một tiếng để được bổ sung nhé!
                  </p>
                </div>
              )}
            </section>
          </div>
        </div>

        <section className="ui-rise rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Timeline</h2>

            <Link
              href={`/activity?assetId=${asset.id}`}
              className="text-sm font-semibold text-teal-700 underline-offset-2 hover:underline"
            >
              Xem tất cả
            </Link>
          </div>

          {asset.histories.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có lịch sử thao tác</p>
          ) : (
            <div className="space-y-5">
              {/* Chỉ hiện tối đa 10 dòng gần nhất ở đây — query đã lấy dư 1
                  dòng (take: 11) để biết còn nhiều hơn hay không, xem đầy đủ
                  thì bấm "Xem tất cả" ở trên. */}
              {asset.histories.slice(0, 10).map((history) => {
                const toEmployee = employees.find(
                  (employee) => employee.id === history.toEmployeeId
                );

                const fromEmployee = employees.find(
                  (employee) => employee.id === history.fromEmployeeId
                );

                // Riêng luân chuyển kho không liên quan tới nhân viên nào —
                // cột "Từ"/"Đến" hiển thị tên kho thay vì để trống.
                const toWarehouse = warehouses.find(
                  (w) => w.id === history.toWarehouseId
                );

                const fromWarehouse = warehouses.find(
                  (w) => w.id === history.fromWarehouseId
                );

                // Riêng ở Timeline dùng "Kho - tên kho" thay vì "mã kho - tên
                // kho" như mọi nơi khác — mã kho và tên kho hay trùng gần
                // giống nhau (VD "RAK 1 - Rak 1"), dễ đọc nhầm thành 1 người
                // dùng chứ không phải 1 kho khi đứng cạnh cột nhân viên.
                const fromWarehouseLabel = fromWarehouse
                  ? `Kho - ${fromWarehouse.name}`
                  : "-";
                const toWarehouseLabel = toWarehouse
                  ? `Kho - ${toWarehouse.name}`
                  : "-";
                const fromEmployeeLabel = fromEmployee?.fullName ?? "-";
                const toEmployeeLabel = toEmployee?.fullName ?? "-";

                // Mỗi loại thao tác có ý nghĩa "Từ"/"Đến" khác nhau — trước
                // đây chỉ tách 2 nhóm (luân chuyển kho vs còn lại), khiến Bàn
                // giao/Thu hồi chỉ hiện được 1 vế nhân viên, bỏ mất vế kho dù
                // dữ liệu đã lưu sẵn cả 2. Giờ hiện đúng theo nghiệp vụ:
                // - Bàn giao: Từ kho xuất -> Đến nhân viên nhận
                // - Thu hồi: Từ nhân viên trả -> Đến kho nhận lại
                // - Luân chuyển kho: Từ kho cũ -> Đến kho mới
                // - Còn lại (nhập/xuất kho, sửa chữa, thanh lý, cập nhật...):
                //   giữ nguyên hiển thị theo nhân viên như trước.
                const tl = TIMELINE_STYLE[history.action] ?? TIMELINE_STYLE.UPDATE;
                let fromLabel = fromEmployeeLabel;
                let toLabel = toEmployeeLabel;

                if (history.action === "WAREHOUSE_TRANSFER") {
                  fromLabel = fromWarehouseLabel;
                  toLabel = toWarehouseLabel;
                } else if (history.action === "TRANSFER") {
                  fromLabel = fromWarehouseLabel;
                  toLabel = toEmployeeLabel;
                } else if (history.action === "RETURN") {
                  fromLabel = fromEmployeeLabel;
                  toLabel = toWarehouseLabel;
                }

                return (
                  <div key={history.id} className="flex gap-3">
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tl.tone}`}
                    >
                      {tl.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">{getHistoryActionLabel(history.action)}</p>
                      <p className="text-xs text-slate-400">
                        <LocalDateTime value={history.createdAt} mode="datetime" />
                      </p>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm sm:grid-cols-4">
                      <TimelineCell label="Từ" value={fromLabel} />
                      <TimelineCell label="Đến" value={toLabel} />
                      <TimelineCell label="Người thực hiện" value={history.createdBy ?? "-"} />
                      <TimelineCell label="Ghi chú" value={history.note ?? "-"} />
                    </div>

                    {history.action === "TRANSFER" && history.toEmployeeId !== null && (
                      <HandoverPhotosBlock
                        // Đổi key khi số ảnh đổi — sau khi bổ sung/xoá ảnh
                        // thành công (redirect về lại trang này) khối được
                        // tạo mới, xoá sạch ảnh đã chọn trong form cũ.
                        key={`${history.id}-${history.photos.length}`}
                        historyId={history.id}
                        returnTo={backHref}
                        photos={history.photos.map((photo) => ({
                          id: photo.id,
                          uploadedBy: photo.uploadedBy,
                          createdAt: photo.createdAt.toISOString(),
                        }))}
                        status={getHandoverPhotoStatus(
                          history.photoDueAt,
                          history.photos.length,
                          photoStatusNow
                        )}
                        photoDueAt={history.photoDueAt?.toISOString() ?? null}
                        canUpload={
                          canManageAsset &&
                          (history.photoDueAt !== null ||
                            (history.id === latestTransferHistory?.id &&
                              asset.currentEmployeeId === history.toEmployeeId))
                        }
                        canDelete={isAdmin}
                      />
                    )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Chỉ Admin — xoá là phá huỷ dữ liệu gốc, dùng khi nhập nhầm/trùng. */}
        {isAdmin && (
          <section className="flex flex-wrap items-center gap-3 rounded-3xl bg-rose-50/70 px-5 py-4 ring-1 ring-rose-100">
            <span className="text-sm font-bold text-rose-700">Vùng nguy hiểm · chỉ Admin</span>
            <span className="min-w-0 flex-1 text-sm text-slate-500">
              Chỉ xoá khi thiết bị nhập nhầm/nhập trùng. Xoá vĩnh viễn thiết bị và toàn bộ lịch sử, không thể hoàn tác.
            </span>
            <DeleteAssetModal
              assetId={asset.id}
              assetLabel={`${asset.assetTag} — ${deviceName} (SN: ${asset.serialNumber})`}
              returnTo={backHref}
            />
          </section>
        )}
      </div>
    </AppLayout>
  );
}

const TILE_TONE = {
  white: "bg-white ring-slate-100",
  sky: "bg-sky-50 ring-sky-100",
  mint: "bg-emerald-50 ring-emerald-100",
  peach: "bg-orange-50 ring-orange-100",
} as const;
const TILE_LABEL = {
  white: "text-slate-400",
  sky: "text-sky-700",
  mint: "text-emerald-700",
  peach: "text-orange-700",
} as const;

function Tile({
  label,
  value,
  sub,
  title,
  tone = "white",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  title?: string;
  tone?: keyof typeof TILE_TONE;
}) {
  return (
    <div className={`ui-rise min-w-0 rounded-2xl p-4 shadow-sm ring-1 ${TILE_TONE[tone]}`}>
      <p className={`text-xs font-semibold ${TILE_LABEL[tone]}`}>{label}</p>
      <div className="mt-1 text-sm font-bold break-words text-slate-900" title={title}>
        {value}
      </div>
      {sub}
    </div>
  );
}

function InfoGroup({ title, tone, children }: { title: string; tone: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className={`mb-1 text-xs font-bold ${tone}`}>{title}</p>
      <div className="divide-y divide-slate-50">{children}</div>
    </div>
  );
}

function KV({ label, value, title }: { label: string; value: React.ReactNode; title?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-[13px]">
      <span className="shrink-0 text-slate-400">{label}</span>
      <span className="min-w-0 text-right font-semibold break-words text-slate-800" title={title}>
        {value}
      </span>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl bg-slate-50 px-2.5 py-2">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="truncate text-[13px] font-bold text-slate-800">{value}</p>
    </div>
  );
}

function TimelineCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="font-semibold break-words text-slate-800">{value}</p>
    </div>
  );
}

// Vòng tròn % bảo hành còn lại.
function WarrantyRing({ percent }: { percent: number | null }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const p = percent ?? 0;
  const color = percent === null ? "#cbd5e1" : p > 25 ? "#10b981" : p > 0 ? "#f59e0b" : "#f43f5e";
  return (
    <div className="relative h-12 w-12 shrink-0">
      <svg viewBox="0 0 48 48" className="h-12 w-12 -rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="#f1f5f9" strokeWidth="5" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${(c * p) / 100} ${c}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-extrabold text-slate-700">
        {percent === null ? "—" : `${p}%`}
      </span>
    </div>
  );
}

const TIMELINE_STYLE: Record<string, { tone: string; icon: React.ReactNode }> = {
  TRANSFER: { tone: "bg-sky-50 text-sky-700", icon: <ArrowRight size={15} /> },
  RETURN: { tone: "bg-emerald-50 text-emerald-700", icon: <ArrowLeft size={15} /> },
  STOCK_IN: { tone: "bg-amber-50 text-amber-700", icon: <Download size={15} /> },
  STOCK_OUT: { tone: "bg-slate-100 text-slate-600", icon: <ArrowRight size={15} /> },
  WAREHOUSE_TRANSFER: { tone: "bg-violet-50 text-violet-700", icon: <ArrowLeftRight size={15} /> },
  REPAIR: { tone: "bg-orange-50 text-orange-700", icon: <Wrench size={15} /> },
  RETIRE: { tone: "bg-rose-50 text-rose-700", icon: <Ban size={15} /> },
  UPDATE: { tone: "bg-slate-100 text-slate-600", icon: <Pencil size={15} /> },
};
