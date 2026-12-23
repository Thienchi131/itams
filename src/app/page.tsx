import { requireRole } from "@/modules/auth/auth.service";
import { ROLE_ADMIN, ROLE_IT, ROLE_PURCHASING, ROLE_USER } from "@/modules/auth/permissions";
import OverviewDashboard from "./OverviewDashboard";
import TodayDashboard from "./TodayDashboard";

// Trang chủ theo vai trò: IT vào "Việc cần làm"; Admin, Thu mua, Viewer vào
// Tổng quan tồn kho. Tổng quan luôn mở được ở /overview.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ warehouseId?: string; regionId?: string }>;
}) {
  const currentUser = await requireRole([ROLE_ADMIN, ROLE_IT, ROLE_USER, ROLE_PURCHASING]);
  if (currentUser.role.name === ROLE_IT) return <TodayDashboard />;
  return <OverviewDashboard searchParams={searchParams} />;
}
