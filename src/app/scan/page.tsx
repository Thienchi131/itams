import AppLayout from "../components/AppLayout";
import { requireLogin } from "@/modules/auth/auth.service";
import Scanner from "./Scanner";

export default async function ScanPage() {
  await requireLogin();

  return (
    <AppLayout>
      <div className="mb-5">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Quét mã thiết bị</h2>
        <p className="mt-1 text-slate-500">
          Quét tem QR hoặc mã vạch serial để mở nhanh trang thiết bị.
        </p>
      </div>
      <Scanner />
    </AppLayout>
  );
}
