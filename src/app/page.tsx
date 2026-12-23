import AppLayout from "./components/AppLayout";
import NotificationBell from "./components/NotificationBell";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN, ROLE_IT, ROLE_PURCHASING, ROLE_USER } from "@/modules/auth/permissions";
import { getHandoverPhotoReminderData } from "@/modules/asset/handover-photo.service";
import { getAssetsInRepair, getPendingIncomingTransfers } from "@/modules/asset/asset.service";
import { countPendingInboxLines, isPurchaseOrderEnabled } from "@/modules/purchase/purchase-order.service";
import WarehouseFilterSelect from "./components/WarehouseFilterSelect";
import { scopedWarehouseCount } from "@/lib/warehouse-filter";
import { truncateSerial } from "@/lib/format";
import LocalDateTime from "./components/LocalDateTime";
import {
  Laptop,
  Smartphone,
  KeyRound,
  Tv,
  ArchiveRestore,
  Wrench,
  PackageSearch,
  Plug,
  Cable,
  ChevronRight,
  ImageIcon,
  PackageOpen,
  Truck,
} from "lucide-react";

// Đếm "còn bao nhiêu trong kho" theo từ khoá xuất hiện trong tên model, vì
// tên model luôn kèm theo cấu hình (VD: "Apple MacBook Air M4 13inch
// 24GB/512GB") nên không thể so khớp theo tên chính xác.
const STOCK_GROUPS = [
  {
    key: "macbook-air-13",
    label: 'MacBook Air 13"',
    icon: <Laptop size={18} />,
    color: "sky",
    keywordGroups: [["macbook", "air", "13"]],
  },
  {
    key: "macbook-pro-14",
    label: 'MacBook Pro 14"',
    icon: <Laptop size={18} />,
    color: "indigo",
    keywordGroups: [["macbook", "pro", "14"]],
  },
  {
    key: "macbook-16",
    label: 'MacBook 16"',
    icon: <Laptop size={18} />,
    color: "violet",
    keywordGroups: [["macbook", "16"]],
  },
  {
    key: "iphone",
    label: "iPhone",
    icon: <Smartphone size={18} />,
    color: "emerald",
    keywordGroups: [["iphone"]],
  },
  {
    key: "yubikey",
    label: "YubiKey",
    icon: <KeyRound size={18} />,
    color: "amber",
    keywordGroups: [["yubikey"]],
  },
  {
    key: "monitor",
    label: "Màn hình",
    icon: <Tv size={18} />,
    color: "rose",
    keywordGroups: [["display"], ["monitor"], ["màn hình"]],
  },
];

// Máy thuộc model gắn tag BACKUP là hàng dự phòng, KHÔNG phải hàng sẵn để
// cấp/load đi — loại khỏi số tồn kho ở thanh tổng + các ô từng dòng máy (đã
// có thẻ "Thiết bị backup" riêng), tránh team load hàng đọc nhầm.
const NOT_BACKUP = { NOT: { model: { tag: "BACKUP" as const } } };

function buildStockWhere(
  keywordGroups: string[][],
  warehouseFilter: { warehouseId?: number | { in: number[] } }
) {
  return {
    ...warehouseFilter,
    ...NOT_BACKUP,
    status: "IN_STOCK" as const,
    OR: keywordGroups.map((group) => ({
      AND: group.map((keyword) => ({
        model: { modelName: { contains: keyword, mode: "insensitive" as const } },
      })),
    })),
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ warehouseId?: string; regionId?: string }>;
}) {
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING]);
  const { warehouseId: warehouseIdParam, regionId: regionIdParam } = await searchParams;

  // User bị gán Region chỉ được xem các kho thuộc Region đó — nhưng 1 Region
  // có thể gồm nhiều kho (VD: Dubai 1, Dubai 2, RAK 1-3), nên vẫn cho chọn
  // qua dropdown, chỉ giới hạn danh sách lựa chọn trong Region. Tài khoản
  // không bị gán Region (Admin) chọn được bất kỳ kho/khu vực nào.
  const regionWarehouseIds = currentUser.regionWarehouseIds;
  const isScoped = Boolean(regionWarehouseIds);

  // Dropdown lọc theo kho phân cấp Khu vực > Kho — load trước để vừa hiển
  // thị vừa validate lựa chọn gửi lên (tránh chọn khu vực/kho ngoài phạm vi
  // được phân quyền qua URL query trực tiếp). Luôn chỉ lấy khu vực CÒN ít
  // nhất 1 kho — khu vực rỗng (VD do migration tự tạo trước đây, giờ đã dồn
  // hết kho sang khu vực khác) không có gì để gộp, hiện ra chỉ gây rối mắt.
  const allRegions = await prisma.region.findMany({
    where: regionWarehouseIds
      ? { warehouses: { some: { id: { in: regionWarehouseIds } } } }
      : { warehouses: { some: {} } },
    include: {
      // Lọc luôn danh sách kho TRONG mỗi khu vực theo đúng phạm vi được
      // phép — nếu không, 1 tài khoản chỉ được gán 1 kho lẻ (warehouseId,
      // không phải cả Region) vẫn sẽ thấy MỌI kho khác cùng khu vực với kho
      // đó trong dropdown (rò rỉ ngoài phạm vi được cấp).
      warehouses: {
        where: regionWarehouseIds ? { id: { in: regionWarehouseIds } } : undefined,
        orderBy: { code: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });

  const unassignedWarehouses = regionWarehouseIds
    ? []
    : await prisma.warehouse.findMany({
        where: { regionId: null },
        orderBy: { code: "asc" },
      });

  const requestedWarehouseId = warehouseIdParam ? Number(warehouseIdParam) : null;
  const selectedWarehouseId =
    requestedWarehouseId &&
    (!regionWarehouseIds || regionWarehouseIds.includes(requestedWarehouseId))
      ? requestedWarehouseId
      : null;

  // Chọn "Toàn bộ khu vực X" chỉ có ý nghĩa khi KHÔNG chọn 1 kho cụ thể —
  // warehouseId (nếu có) luôn ưu tiên hơn regionId trên URL.
  const requestedRegionId = regionIdParam ? Number(regionIdParam) : null;
  const selectedRegion =
    !selectedWarehouseId && requestedRegionId
      ? allRegions.find((region) => region.id === requestedRegionId) ?? null
      : null;

  // Danh sách warehouseId dùng để lọc số liệu: ưu tiên khu vực vừa chọn tay
  // trên dropdown, nếu không thì rơi về phạm vi Region tài khoản đang bị gán
  // (null = không giới hạn, chỉ Admin).
  const effectiveWarehouseIds = selectedRegion
    ? selectedRegion.warehouses.map((w) => w.id)
    : regionWarehouseIds;

  const warehouseFilter = selectedWarehouseId
    ? { warehouseId: selectedWarehouseId }
    : effectiveWarehouseIds
      ? { warehouseId: { in: effectiveWarehouseIds } }
      : {};

  const [
    totalAssets,
    backupInStockCount,
    inStockAssets,
    availableInStock,
    repairAssets,
    employeeCount,
    latestAssets,
    warehouses,
    stockCounts,
    pendingLiquidationCount,
    doneLiquidationCount,
    adapterInStock,
    cableInStock,
    phoneInStockCount,
    laptopInStockCount,
    categoryLookup,
  ] = await Promise.all([
    prisma.asset.count({ where: warehouseFilter }),
    // Thiết bị BACKUP còn trong kho — model gắn tag "BACKUP" (Cài đặt > Tag
    // Model), trạng thái Trong kho, theo kho/khu vực đang xem. Thay cho thẻ
    // "Đã cấp phát" trước đây.
    prisma.asset.count({
      where: { ...warehouseFilter, status: "IN_STOCK", model: { tag: "BACKUP" } },
    }),
    prisma.asset.count({ where: { ...warehouseFilter, status: "IN_STOCK" } }),
    prisma.asset.count({ where: { ...warehouseFilter, status: "IN_STOCK", ...NOT_BACKUP } }),
    prisma.asset.count({ where: { ...warehouseFilter, status: "REPAIR" } }),
    // Số nhân viên đang giữ ít nhất 1 thiết bị trong phạm vi được xem — Employee
    // không có warehouseId riêng nên phải lọc qua quan hệ asset đang cấp phát
    // (currentEmployeeId) để ra đúng phạm vi kho/khu vực đang chọn.
    prisma.employee.count({
      where: { assets: { some: { ...warehouseFilter, status: "ASSIGNED" } } },
    }),
    prisma.asset.findMany({
      where: warehouseFilter,
      // Trước đây "take: 5" cố định — khi khung "Phân bổ theo kho" bên phải
      // cao lên (nhiều kho hơn), khung này thấp hơn hẳn, để lại khoảng trống
      // trắng xấu bên dưới. Tăng lên 7 dòng dữ liệu THẬT (không phải đệm
      // trống) để 2 khung cân đối hơn; nếu vẫn còn lệch chút vì số kho tăng
      // tiếp, phần overflow-y-auto bên dưới tự cuộn riêng, không phá layout.
      take: 7,
      orderBy: { createdAt: "desc" },
      include: {
        model: true,
        currentEmployee: true,
        warehouse: true,
      },
    }),
    prisma.warehouse.findMany({
      where: selectedWarehouseId
        ? { id: selectedWarehouseId }
        : effectiveWarehouseIds
          ? { id: { in: effectiveWarehouseIds } }
          : {},
      include: {
        _count: {
          select: { assets: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    Promise.all(
      STOCK_GROUPS.map((group) =>
        prisma.asset.count({
          where: buildStockWhere(group.keywordGroups, warehouseFilter),
        })
      )
    ),
    // Chờ thanh lý = status RETIRED nhưng chưa xác nhận xử lý xong
    // (liquidatedAt còn trống). Đã thanh lý = đã xác nhận (liquidatedAt có
    // giá trị). Xem thêm /assets/liquidation.
    prisma.asset.count({
      where: { ...warehouseFilter, status: "RETIRED", liquidatedAt: null },
    }),
    prisma.asset.count({
      where: { ...warehouseFilter, status: "RETIRED", liquidatedAt: { not: null } },
    }),
    // Số Adapter/Cáp sạc CÒN TỒN TRONG KHO — đếm qua AssetAccessory (phụ
    // kiện gắn theo từng thiết bị), chỉ tính phụ kiện của thiết bị đang
    // IN_STOCK (chưa cấp phát cho ai). Lọc kho/khu vực qua quan hệ "asset"
    // (AssetAccessory không có warehouseId riêng). Cộng dồn "quantity" thay
    // vì đếm số dòng — dù thực tế hiện tại luôn tạo quantity=1/dòng (xem
    // setAssetAccessories), sum vẫn đúng nếu sau này có dòng quantity > 1.
    prisma.assetAccessory.aggregate({
      _sum: { quantity: true },
      where: { name: "Adapter", asset: { status: "IN_STOCK", ...warehouseFilter } },
    }),
    prisma.assetAccessory.aggregate({
      _sum: { quantity: true },
      where: { name: "Cáp sạc", asset: { status: "IN_STOCK", ...warehouseFilter } },
    }),
    // Thẻ "Điện thoại"/"Laptop" đếm theo Loại thiết bị (AssetCategory gán
    // trên Model) — khác với thẻ "iPhone"/"MacBook..." bên trên vốn chỉ khớp
    // theo TỪ KHOÁ trong tên model (chỉ ra đúng hàng Apple). 2 thẻ mới này
    // cần gộp MỌI hãng (Samsung, Xiaomi, Dell, HP, Lenovo...) nên phải đếm
    // qua quan hệ category thay vì so khớp tên.
    prisma.asset.count({
      where: {
        ...warehouseFilter,
        status: "IN_STOCK",
        model: { category: { name: "Điện thoại" } },
        ...NOT_BACKUP,
      },
    }),
    prisma.asset.count({
      where: {
        ...warehouseFilter,
        status: "IN_STOCK",
        model: { category: { name: "Laptop" } },
        ...NOT_BACKUP,
      },
    }),
    prisma.assetCategory.findMany({
      where: { name: { in: ["Điện thoại", "Laptop"] } },
      select: { id: true, name: true },
    }),
  ]);

  const adapterInStockCount = adapterInStock._sum.quantity ?? 0;
  const cableInStockCount = cableInStock._sum.quantity ?? 0;
  const phoneCategoryId =
    categoryLookup.find((category) => category.name === "Điện thoại")?.id ?? null;
  const laptopCategoryId =
    categoryLookup.find((category) => category.name === "Laptop")?.id ?? null;

  const selectedWarehouse = selectedWarehouseId
    ? (allRegions.flatMap((r) => r.warehouses).find((w) => w.id === selectedWarehouseId) ??
      unassignedWarehouses.find((w) => w.id === selectedWarehouseId))
    : null;

  // Chuỗi hiển thị phụ đề Dashboard: ưu tiên kho cụ thể > khu vực vừa chọn
  // tay > khu vực mặc định của tài khoản bị giới hạn (chưa chọn gì).
  const scopeLabel = selectedWarehouse
    ? `${selectedWarehouse.code} - ${selectedWarehouse.name}`
    : selectedRegion
      ? `Khu vực ${selectedRegion.name}`
      : isScoped && currentUser.warehouse
        ? `${currentUser.warehouse.code} - ${currentUser.warehouse.name}`
        : isScoped && currentUser.region
          ? `Khu vực ${currentUser.region.name}`
          : "";

  // Trước đây liệt kê TẤT CẢ các kho (17+ kho hiện tại), mỗi kho 1 màu sinh
  // tự động — với nhiều kho như vậy, nhiều kho vô tình ra màu rất giống
  // nhau (VD nhiều kho cùng ra sắc xanh lá, nhiều kho cùng ra sắc tím) nên
  // biểu đồ tròn/chú thích không phân biệt nổi kho nào với kho nào, dù số
  // liệu vẫn đúng — đây chính là lỗi màu user báo. Mắt người chỉ phân biệt
  // tốt tối đa khoảng 7-8 màu cạnh nhau; nhiều hơn thì bắt buộc phải gộp
  // bớt, không phải sinh thêm màu. Nên chỉ hiển thị riêng 7 kho có số
  // lượng tài sản lớn nhất (đủ để nhìn ra bức tranh chính), các kho còn lại
  // (thường chiếm % rất nhỏ — xem ảnh user gửi: nhiều kho chỉ 0-1%) gộp
  // chung vào 1 mục "Khác" màu xám trung tính — vừa dễ phân biệt, vừa
  // không làm loãng thông tin bằng hàng chục dòng gần như 0%.
  const WAREHOUSE_CHART_TOP_N = 7;
  const sortedWarehouseCounts = warehouses
    .filter((warehouse) => warehouse._count.assets > 0)
    .map((warehouse) => ({
      name: `${warehouse.code} - ${warehouse.name}`,
      count: warehouse._count.assets,
    }))
    .sort((a, b) => b.count - a.count);
  const topWarehouseCounts = sortedWarehouseCounts.slice(0, WAREHOUSE_CHART_TOP_N);
  const otherWarehouseCount = sortedWarehouseCounts
    .slice(WAREHOUSE_CHART_TOP_N)
    .reduce((sum, warehouse) => sum + warehouse.count, 0);
  const warehouseData =
    otherWarehouseCount > 0
      ? [...topWarehouseCounts, { name: "Khác", count: otherWarehouseCount, isOther: true }]
      : topWarehouseCounts;

  const stockPercent = totalAssets ? Math.round((inStockAssets / totalAssets) * 100) : 0;
  const repairPercent = totalAssets ? Math.round((repairAssets / totalAssets) * 100) : 0;

  // Giữ nguyên phạm vi kho/khu vực đang xem trên Dashboard khi bấm vào các
  // thẻ thống kê để nhảy sang trang Tài sản — không thì bấm vào từ Dashboard
  // đang lọc theo 1 kho cụ thể lại ra danh sách KHÔNG lọc kho, gây hiểu nhầm
  // số liệu không khớp nhau.
  const scopeQuery = selectedWarehouseId
    ? `warehouseId=${selectedWarehouseId}`
    : selectedRegion
      ? `regionId=${selectedRegion.id}`
      : "";

  function assetsLink(params: {
    status?: string;
    q?: string;
    adapter?: string;
    cable?: string;
    categoryId?: number | null;
    modelTag?: "BACKUP" | "OK";
  }) {
    const parts = [
      params.status ? `status=${params.status}` : "",
      params.q ? `q=${encodeURIComponent(params.q)}` : "",
      params.adapter ? `adapter=${params.adapter}` : "",
      params.cable ? `cable=${params.cable}` : "",
      params.categoryId ? `categoryId=${params.categoryId}` : "",
      params.modelTag ? `modelTag=${params.modelTag}` : "",
      scopeQuery,
    ].filter(Boolean);

    return `/assets${parts.length > 0 ? `?${parts.join("&")}` : ""}`;
  }

  // Việc cần làm hôm nay — chỉ IT (người trực tiếp xử lý kho). Admin, Thu
  // mua, Viewer xem trang tổng quan tồn kho như cũ.
  const isIT = currentUser.role.name === ROLE_IT;
  const purchaseOn = isIT ? await isPurchaseOrderEnabled() : false;
  const [handoverReminder, incomingTransfers, repairList, inboxCount] = isIT
    ? await Promise.all([
        getHandoverPhotoReminderData(currentUser.fullName, regionWarehouseIds),
        getPendingIncomingTransfers(regionWarehouseIds),
        getAssetsInRepair(regionWarehouseIds),
        purchaseOn ? countPendingInboxLines(regionWarehouseIds) : Promise.resolve(0),
      ])
    : [null, [], [], 0];
  const repairFollowUp = repairList.filter((asset) => asset.needsFollowUp).length;
  type Task = { href: string; tone: keyof typeof TASK_TONE; icon: React.ReactNode; title: string; meta: string };
  const tasks: Task[] = [];
  if (inboxCount > 0)
    tasks.push({ href: "/purchase-orders/inbox", tone: "rose", icon: <PackageOpen size={19} />, title: `Nhập S/N cho ${inboxCount} dòng hàng order đã về kho`, meta: "Quá 2 ngày chưa nhập sẽ khoá các trang khác" });
  if (handoverReminder && handoverReminder.overdueEmployeeCount > 0)
    tasks.push({ href: "/assets/handover-photos", tone: "amber", icon: <ImageIcon size={19} />, title: `Bổ sung ảnh bàn giao cho ${handoverReminder.overdueEmployeeCount} nhân viên`, meta: "Chụp bù trong 1 phút từ điện thoại" });
  if (incomingTransfers.length > 0)
    tasks.push({ href: "/assets/transfers", tone: "violet", icon: <Truck size={19} />, title: `Xác nhận ${incomingTransfers.length} thiết bị đang chuyển đến kho bạn`, meta: "Bấm Xác nhận khi đã nhận đủ máy" });
  if (repairFollowUp > 0)
    tasks.push({ href: "/assets/warranty", tone: "sky", icon: <Wrench size={19} />, title: `Cập nhật ${repairFollowUp} thiết bị sửa chữa quá hạn`, meta: "Gia hạn, sửa xong hoặc không sửa được" });

  const otherStock = Math.max(0, availableInStock - stockCounts.reduce((sum, n) => sum + n, 0));
  const stockSegments = [
    ...STOCK_GROUPS.map((group, index) => ({ label: group.label, count: stockCounts[index], color: STOCK_TONE[group.color].bar })),
    { label: "Khác", count: otherStock, color: "#e2e8f0" },
  ].filter((segment) => segment.count > 0);
  // Giờ theo múi giờ server; chỉ dùng cho câu chào.
  const hour = new Date().getHours();
  const greeting = hour < 11 ? "Chào buổi sáng" : hour < 14 ? "Chào buổi trưa" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";

  // Lời chào đặt TRÊN các thẻ nhắc việc của AppLayout (xem prop hero).
  const hero = (
    <section className="ui-rise relative flex flex-col items-start gap-5 rounded-3xl bg-gradient-to-r from-[#e6faf5] via-[#eef0ff] to-[#fdf0f7] p-5 sm:flex-row sm:items-center sm:px-6 sm:py-6">
      <HeroClouds />
      <div className="relative z-10 -my-4 hidden h-[120px] w-[120px] shrink-0 sm:block" aria-hidden>
        {/* bóng mờ dưới chân — gà bay lơ lửng phía trên */}
        <span className="ui-hover-shadow absolute bottom-1 left-1/2 h-3 w-16 -translate-x-1/2 rounded-full bg-slate-400/25 blur-[3px]" />
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh trong public/, không cần pipeline tối ưu ảnh của Next */}
        <img
          src="/mascot-chicken-lg.png"
          alt="ITAMS mascot"
          width={120}
          height={120}
          className="ui-hover relative h-[120px] w-[120px] object-contain drop-shadow-[0_10px_14px_rgb(15_118_110/0.18)]"
        />
      </div>
      <div className="relative z-10 min-w-0 flex-1">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">
          {greeting}, {currentUser.fullName}!
        </h1>
        <p className="mt-1 text-[15px] text-slate-600">
          {isIT && tasks.length > 0 ? `Hôm nay có ${tasks.length} việc cần bạn xử lý` : "Tổng quan tồn kho"}
          {scopeLabel ? ` — ${scopeLabel}` : " — tất cả kho"}
        </p>
      </div>
      <div className="relative z-10 flex w-full items-center gap-3 sm:w-auto sm:shrink-0">
        {(!isScoped || scopedWarehouseCount(allRegions, unassignedWarehouses) > 1) && (
          <WarehouseFilterSelect
            regions={allRegions}
            unassignedWarehouses={unassignedWarehouses}
            selectedWarehouseId={selectedWarehouseId}
            selectedRegionId={selectedRegion?.id ?? null}
          />
        )}
        <NotificationBell />
      </div>
    </section>
  );

  return (
    <AppLayout hideTopbar hero={hero}>
      <div className="mx-auto max-w-[1400px] space-y-4">

        {/* Việc cần làm (IT) */}
        {isIT && tasks.length > 0 && (
          <section className="ui-rise rounded-3xl bg-white p-4 shadow-sm [animation-delay:60ms]">
            <h2 className="mb-1 text-base font-bold text-slate-900">Việc cần làm hôm nay</h2>
            <div className="grid gap-2.5 md:grid-cols-2">
              {tasks.map((task) => (
                <Link
                  key={task.href}
                  href={task.href}
                  className={`ui-lift flex items-center gap-3 rounded-2xl p-3 ring-1 ring-inset ${TASK_TONE[task.tone].card}`}
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${TASK_TONE[task.tone].icon}`}>
                    {task.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-bold ${TASK_TONE[task.tone].title}`}>{task.title}</span>
                    <span className={`block text-xs ${TASK_TONE[task.tone].meta}`}>{task.meta}</span>
                  </span>
                  <ChevronRight size={18} className={`shrink-0 ${TASK_TONE[task.tone].arrow}`} />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Tổng tồn kho + tỉ lệ theo dòng máy */}
        <section className="ui-rise flex flex-col gap-4 rounded-3xl bg-white px-5 py-4 shadow-sm [animation-delay:90ms] lg:flex-row lg:items-center">
          <Link href={assetsLink({ status: "IN_STOCK", modelTag: "OK" })} className="flex shrink-0 items-center gap-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <PackageSearch size={20} />
            </span>
            <span>
              <span className="block text-xs font-semibold text-slate-500">Tồn kho sẵn cấp</span>
              <span className="block text-2xl font-extrabold leading-tight tracking-tight text-slate-900">{availableInStock}</span>
              {backupInStockCount > 0 && (
                <span className="block text-[11px] text-slate-400">không tính {backupInStockCount} máy backup</span>
              )}
            </span>
          </Link>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full bg-slate-100">
              {stockSegments.map((segment, index) => (
                <span
                  key={segment.label}
                  title={`${segment.label}: ${segment.count}`}
                  className="ui-grow block h-full"
                  style={{
                    width: `${availableInStock ? (segment.count / availableInStock) * 100 : 0}%`,
                    background: segment.color,
                    animationDelay: `${index * 80}ms`,
                  }}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {stockSegments.map((segment) => (
                <span key={segment.label} className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="h-2 w-2 rounded-[3px]" style={{ background: segment.color }} />
                  {segment.label} · {segment.count}
                </span>
              ))}
            </div>
          </div>
          <Link
            href={assetsLink({ status: "IN_STOCK", modelTag: "OK" })}
            className="inline-flex min-h-9 shrink-0 items-center rounded-xl bg-slate-100 px-3.5 text-[13px] font-bold text-slate-900 hover:bg-slate-200"
          >
            Xem danh sách →
          </Link>
        </section>

        {/* Từng dòng máy */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {STOCK_GROUPS.map((group, index) => (
            <StockTile
              key={group.key}
              icon={group.icon}
              label={group.label}
              value={stockCounts[index]}
              tone={group.color}
              delay={index * 50}
              href={assetsLink({ status: "IN_STOCK", q: group.keywordGroups[0].join(" "), modelTag: "OK" })}
            />
          ))}
          <StockTile icon={<Smartphone size={18} />} label="Điện thoại" value={phoneInStockCount} tone="cyan" delay={300} href={assetsLink({ status: "IN_STOCK", categoryId: phoneCategoryId, modelTag: "OK" })} />
          <StockTile icon={<Laptop size={18} />} label="Laptop" value={laptopInStockCount} tone="fuchsia" delay={350} href={assetsLink({ status: "IN_STOCK", categoryId: laptopCategoryId, modelTag: "OK" })} />
        </section>

        {/* Phụ kiện & dự phòng */}
        <section className="grid gap-3 sm:grid-cols-3">
          <AccessoryCard icon={<ArchiveRestore size={18} />} label="Thiết bị backup" value={backupInStockCount} href={assetsLink({ status: "IN_STOCK", modelTag: "BACKUP" })} />
          <AccessoryCard icon={<Plug size={18} />} label="Adapter" value={adapterInStockCount} href={assetsLink({ status: "IN_STOCK", adapter: "yes" })} />
          <AccessoryCard icon={<Cable size={18} />} label="Cáp sạc" value={cableInStockCount} href={assetsLink({ status: "IN_STOCK", cable: "yes" })} />
        </section>

        <section className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-3">
          <div className="ui-rise flex min-w-0 flex-col overflow-hidden rounded-3xl bg-white shadow-sm lg:col-span-2">
            <div className="flex items-center justify-between px-5 pb-1 pt-4">
              <h2 className="text-base font-bold text-slate-900">Thiết bị mới nhập gần đây</h2>
              <Link href="/assets" className="text-sm font-semibold text-teal-700 hover:underline">
                Xem tất cả
              </Link>
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-2 pb-3">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="whitespace-nowrap text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">S/N</th>
                    <th className="px-3 py-2 text-left font-semibold">Thiết bị</th>
                    <th className="px-3 py-2 text-left font-semibold">Người dùng</th>
                    <th className="px-3 py-2 text-left font-semibold">Kho</th>
                    <th className="px-3 py-2 text-left font-semibold">Ngày nhập</th>
                  </tr>
                </thead>
                <tbody>
                  {latestAssets.map((asset) => (
                    <tr key={asset.id} className="border-t border-slate-100 hover:bg-slate-50">
                      <td className="px-3 py-2.5" title={asset.serialNumber ?? undefined}>
                        <Link href={`/assets/${asset.id}`} className="font-bold text-slate-900 hover:text-teal-700">
                          {asset.serialNumber ? truncateSerial(asset.serialNumber) : asset.assetTag}
                        </Link>
                        <span className="block text-xs text-slate-500">{asset.assetTag}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {asset.model.brand} {asset.model.modelName}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {asset.status === "ASSIGNED" ? (asset.currentEmployee?.fullName ?? "—") : "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className="inline-flex whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700"
                          title={asset.warehouse ? `${asset.warehouse.code} - ${asset.warehouse.name}` : undefined}
                        >
                          {asset.warehouse ? asset.warehouse.code : "—"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-500">
                        <LocalDateTime value={asset.createdAt} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <WarehouseChart total={totalAssets} data={warehouseData} />
        </section>

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard href="/employees" tone="indigo" label="Số lượng nhân viên" value={employeeCount} sub="nhân viên đang có thiết bị" />
          <StatCard href="/assets/warranty" tone="amber" label="Đang sửa chữa / bảo hành" value={repairAssets} percent={repairPercent} />
          <StatCard href={assetsLink({ status: "IN_STOCK" })} tone="sky" label="Chưa được cấp phát" value={inStockAssets} percent={stockPercent} />
          <LiquidationCard
            href={`/assets/liquidation${scopeQuery ? `?${scopeQuery}` : ""}`}
            pendingCount={pendingLiquidationCount}
            doneCount={doneLiquidationCount}
          />
        </section>
      </div>
    </AppLayout>
  );
}



// Trước đây sinh màu theo "golden angle" (137.508°) để tránh trùng màu như
// mảng cố định 5 màu cũ — nhưng với 11+ kho, khoảng cách hue theo công thức
// này vẫn khiến nhiều kho rơi vào CÙNG một "vùng màu" mà mắt người gọi tên
// giống nhau (VD hue 137.5°, 105°, 157.5°, 125° đều đọc là "xanh lá" dù số
// hue khác nhau) — vẫn là lỗi trùng màu, chỉ tinh vi hơn, đúng như bug user
// chụp màn hình báo lại. Mắt người phân biệt tốt tối đa khoảng 7-8 màu cạnh
// nhau (không phải sinh vô hạn màu); nên chuyển sang 1 bảng màu CỐ ĐỊNH, đã
// được kiểm chứng để nhìn tách bạch kể cả với người mù màu (CVD) — mỗi kho
// trong top 7 nhận đúng 1 màu theo thứ tự cố định, và "Khác" (các kho nhỏ
// gộp lại — xem warehouseData ở trên) luôn là màu xám trung tính, không
// trùng với màu của bất kỳ kho thật nào.
const WAREHOUSE_CHART_COLORS = [
  "#2a78d6", // 1 xanh dương
  "#eb6834", // 2 cam
  "#1baf7a", // 3 xanh ngọc
  "#eda100", // 4 vàng
  "#e87ba4", // 5 hồng cánh sen
  "#008300", // 6 xanh lá
  "#4a3aa7", // 7 tím
];
const WAREHOUSE_CHART_OTHER_COLOR = "#898781"; // xám trung tính, dành riêng cho "Khác"

function colorForIndex(index: number, isOther?: boolean): string {
  if (isOther) return WAREHOUSE_CHART_OTHER_COLOR;
  return WAREHOUSE_CHART_COLORS[index % WAREHOUSE_CHART_COLORS.length];
}

type WarehouseSlice = { name: string; count: number; isOther?: boolean };

function WarehouseChart({ total, data }: { total: number; data: WarehouseSlice[] }) {
  let start = 0;

  const gradient = data.length
    ? data
        .map((item: WarehouseSlice, index: number) => {
          const percent = total ? (item.count / total) * 100 : 0;
          const part = `${colorForIndex(index, item.isOther)} ${start}% ${start + percent}%`;
          start += percent;
          return part;
        })
        .join(", ")
    : "#e5e7eb 0% 100%";

  return (
    <div className="ui-rise rounded-3xl bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-base font-bold text-slate-900">Phân bổ theo kho</h3>

      <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full" style={{ background: `conic-gradient(${gradient})` }}>
        <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full bg-white shadow-inner">
          <div className="text-lg font-extrabold">{total}</div>
          <div className="text-[10px] text-slate-500">Tài sản</div>
        </div>
      </div>

      {/* Trước đây giới hạn max-h-[260px] + overflow-y-auto để khung này
          không cao hơn khung "Thiết bị mới nhập gần đây" bên trái — nhưng
          user muốn xem đủ toàn bộ danh sách kho cùng lúc, không phải cuộn.
          Bỏ giới hạn chiều cao: hiện đủ hết các dòng. Khung trái đã tự
          items-stretch theo khung phải (xem grid cha) nên 2 khung vẫn luôn
          cao bằng nhau — chỉ là giờ "bằng nhau" theo chiều cao thật của
          danh sách kho, không còn cắt bớt kho nào. */}
      <div className="mt-4 space-y-2">
        {data.map((item: WarehouseSlice, index: number) => {
          const percent = total ? Math.round((item.count / total) * 100) : 0;

          return (
            <div
              key={`${item.name}-${index}`}
              className="flex items-center justify-between gap-2 text-[13px]"
            >
              {/* min-w-0 BẮT BUỘC ở đây — mặc định flex item không tự co nhỏ
                  hơn nội dung của nó (min-width: auto), nên tên kho dài (VD
                  "SUBIC - Phil - Subic", "BK - Thai - Bangkok") sẽ đẩy tràn
                  ngang ra khỏi khung thay vì rút gọn lại, dù khung có
                  overflow-y-auto (chỉ xử lý tràn dọc, không xử lý tràn
                  ngang). truncate + title để vẫn xem được tên đầy đủ khi
                  hover, không phụ thuộc sau này có thêm bao nhiêu kho hoặc
                  tên kho dài cỡ nào. */}
              <div
                className="flex min-w-0 items-center gap-2 text-slate-600"
                title={item.name}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorForIndex(index, item.isOther) }} />
                <span className="truncate">{item.name}</span>
              </div>
              <div className="shrink-0 font-bold text-slate-700">
                {item.count} <span className="font-normal text-slate-400">({percent}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}


// Gộp chung 2 con số (Chờ/Đã thanh lý) vào 1 khung — khác AlertProgressCard
// (chỉ hiện được đúng 1 giá trị + thanh %) vì thẻ này cần hiện song song 2
// trạng thái thuộc cùng 1 nhóm (xem thêm ghi chú ở page.tsx: liquidatedAt
// tách "Chờ" vs "Đã" trong cùng status RETIRED).

const STOCK_TONE: Record<string, { tile: string; icon: string; bar: string }> = {
  sky: { tile: "bg-sky-50", icon: "text-sky-600", bar: "#7dd3fc" },
  indigo: { tile: "bg-indigo-50", icon: "text-indigo-600", bar: "#a5b4fc" },
  violet: { tile: "bg-violet-50", icon: "text-violet-600", bar: "#c4b5fd" },
  emerald: { tile: "bg-emerald-50", icon: "text-emerald-600", bar: "#6ee7b7" },
  amber: { tile: "bg-amber-50", icon: "text-amber-600", bar: "#fcd34d" },
  rose: { tile: "bg-rose-50", icon: "text-rose-600", bar: "#fda4af" },
  cyan: { tile: "bg-cyan-50", icon: "text-cyan-700", bar: "#67e8f9" },
  fuchsia: { tile: "bg-fuchsia-50", icon: "text-fuchsia-600", bar: "#f0abfc" },
};

// Mỗi việc 1 tông màu: nền thẻ nhạt + ô icon đậm + chữ cùng tông.
const TASK_TONE = {
  rose: { card: "bg-rose-50 ring-rose-100 hover:bg-rose-100/70", icon: "bg-rose-500", title: "text-rose-900", meta: "text-rose-700", arrow: "text-rose-400" },
  amber: { card: "bg-amber-50 ring-amber-100 hover:bg-amber-100/70", icon: "bg-amber-500", title: "text-amber-900", meta: "text-amber-800", arrow: "text-amber-500" },
  violet: { card: "bg-violet-50 ring-violet-100 hover:bg-violet-100/70", icon: "bg-violet-500", title: "text-violet-900", meta: "text-violet-700", arrow: "text-violet-400" },
  sky: { card: "bg-sky-50 ring-sky-100 hover:bg-sky-100/70", icon: "bg-sky-500", title: "text-sky-900", meta: "text-sky-700", arrow: "text-sky-400" },
};

function StockTile({
  icon,
  label,
  value,
  tone,
  href,
  delay,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: string;
  href: string;
  delay: number;
}) {
  const t = STOCK_TONE[tone] ?? STOCK_TONE.sky;
  return (
    <Link
      href={href}
      className={`ui-rise ui-lift flex items-center gap-2.5 rounded-2xl p-3 ${t.tile}`}
      style={{ animationDelay: `${120 + delay}ms` }}
    >
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-white ${t.icon}`}>{icon}</span>
      <span>
        <span className="block text-lg font-extrabold leading-tight text-slate-900">{value}</span>
        <span className="block truncate text-xs font-semibold text-slate-600">{label}</span>
      </span>
    </Link>
  );
}

function AccessoryCard({ icon, label, value, href }: { icon: React.ReactNode; label: string; value: number; href: string }) {
  return (
    <Link href={href} className="ui-rise ui-lift flex items-center gap-3 rounded-2xl bg-white px-4 py-2.5 shadow-sm">
      <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-slate-50 text-teal-700">{icon}</span>
      <span className="flex-1 text-sm font-semibold text-slate-700">{label}</span>
      <span className="text-xl font-extrabold text-slate-900">{value}</span>
    </Link>
  );
}

const STAT_TONE = {
  indigo: { bg: "bg-indigo-50", label: "text-indigo-700", bar: "bg-indigo-400" },
  amber: { bg: "bg-amber-50", label: "text-amber-700", bar: "bg-amber-400" },
  sky: { bg: "bg-sky-50", label: "text-sky-700", bar: "bg-sky-400" },
};

function StatCard({
  href,
  tone,
  label,
  value,
  percent,
  sub,
}: {
  href: string;
  tone: keyof typeof STAT_TONE;
  label: string;
  value: number;
  percent?: number;
  sub?: string;
}) {
  const t = STAT_TONE[tone];
  return (
    <Link href={href} className={`ui-rise ui-lift block rounded-2xl p-4 ${t.bg}`}>
      <p className={`text-sm font-bold ${t.label}`}>{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-slate-900">{value}</p>
      {percent !== undefined ? (
        <>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white">
            <span className={`ui-grow block h-full rounded-full ${t.bar}`} style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-1.5 text-[13px] text-slate-500">{percent}% tổng thiết bị</p>
        </>
      ) : (
        <p className="mt-1 text-[13px] text-slate-500">{sub}</p>
      )}
    </Link>
  );
}

function LiquidationCard({
  href,
  pendingCount,
  doneCount,
}: {
  href: string;
  pendingCount: number;
  doneCount: number;
}) {
  return (
    <Link href={href} className="ui-rise ui-lift block rounded-2xl bg-slate-100 p-4">
      <p className="text-sm font-bold text-slate-600">Thanh lý</p>
      <div className="mt-1.5 flex gap-6">
        <span>
          <span className="block text-2xl font-extrabold text-slate-900">{pendingCount}</span>
          <span className="block text-[13px] text-slate-500">Chờ thanh lý</span>
        </span>
        <span>
          <span className="block text-2xl font-extrabold text-slate-900">{doneCount}</span>
          <span className="block text-[13px] text-slate-500">Đã thanh lý</span>
        </span>
      </div>
    </Link>
  );
}

// Mây trang trí trôi từ phải sang trái sau lời chào (chỉ để đẹp, không bấm được).
// Mỗi đám mây nằm trong 1 lớp rộng bằng banner, lớp đó trượt từ phải qua
// trái; delay âm để vừa mở trang đã có mây rải khắp banner.
const CLOUDS = [
  { top: "12%", size: 74, opacity: 0.9, duration: "38s", delay: "-4s" },
  { top: "52%", size: 52, opacity: 0.7, duration: "52s", delay: "-22s" },
  { top: "24%", size: 96, opacity: 0.75, duration: "64s", delay: "-40s" },
  { top: "62%", size: 64, opacity: 0.85, duration: "46s", delay: "-31s" },
];

function HeroClouds() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden>
      {CLOUDS.map((c, i) => (
        <div
          key={i}
          className="ui-cloud absolute inset-x-0"
          style={{ top: c.top, animationDuration: c.duration, animationDelay: c.delay }}
        >
          <svg width={c.size} height={c.size * 0.55} viewBox="0 0 100 55" style={{ opacity: c.opacity, filter: "drop-shadow(0 4px 6px rgb(148 163 184 / 0.22))" }}>
            <path
              d="M22 50h58a18 18 0 0 0 1-36 24 24 0 0 0-45-6A16 16 0 0 0 14 22 14 14 0 0 0 22 50z"
              fill="white"
            />
          </svg>
        </div>
      ))}
    </div>
  );
}

