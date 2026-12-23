import OverviewDashboard from "../OverviewDashboard";

// Tổng quan tồn kho — trang chủ của Admin/Thu mua/Viewer ("/"), còn IT mở từ
// menu Hôm nay › Tổng quan (trang chủ IT là "Việc cần làm").
export default function OverviewPage(props: {
  searchParams: Promise<{ warehouseId?: string; regionId?: string }>;
}) {
  return <OverviewDashboard {...props} />;
}
