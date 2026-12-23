// Khấu hao còn lại của thiết bị (đường thẳng theo tháng):
//   giá trị còn lại = (giá mua / số tháng khấu hao) × (số tháng khấu hao − số tháng đã dùng)
//   số tháng đã dùng = thời điểm tính − ngày mua (ngày trên hoá đơn)
// Số tháng khấu hao theo QUY ĐỊNH CÔNG TY cho từng loại:
//   60: máy tính (laptop Windows, MacBook) và màn hình Apple
//   48: màn hình hãng khác (Dell…), điện thoại
//   36: thiết bị khác

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

const LAPTOP = ["laptop", "macbook", "notebook"];
const SCREEN = ["man hinh", "monitor", "display"];
const PHONE = ["dien thoai", "iphone", "phone"];

export function depreciationLifeMonths(categoryName: string | null | undefined, brand: string | null | undefined): number {
  const cat = normalize(categoryName ?? "");
  const br = normalize(brand ?? "");
  if (LAPTOP.some((k) => cat.includes(k))) return 60;
  if (SCREEN.some((k) => cat.includes(k))) return br.includes("apple") ? 60 : 48;
  if (PHONE.some((k) => cat.includes(k))) return 48;
  return 36;
}

/** Số tháng tròn đã qua từ ngày mua tới ngày tính (chưa đủ tháng thì chưa tính). */
export function monthsElapsed(from: Date, to: Date): number {
  let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

export function remainingValue(price: number, lifeMonths: number, elapsed: number): number {
  if (!(price > 0) || lifeMonths <= 0) return 0;
  const left = Math.max(0, lifeMonths - elapsed);
  return Math.round((price / lifeMonths) * left * 100) / 100;
}
