import { test } from "node:test";
import assert from "node:assert/strict";
import { depreciationLifeMonths, monthsElapsed, remainingValue } from "./depreciation.ts";

test("khấu hao: số tháng theo loại thiết bị", () => {
  assert.equal(depreciationLifeMonths("Macbook", "Apple"), 60);
  assert.equal(depreciationLifeMonths("Laptop", "Dell"), 60);
  assert.equal(depreciationLifeMonths("Màn hình", "Apple"), 60);
  assert.equal(depreciationLifeMonths("Màn hình", "Dell"), 48);
  assert.equal(depreciationLifeMonths("Điện thoại", "Apple"), 48);
  assert.equal(depreciationLifeMonths("iPhone", "Apple"), 48);
  assert.equal(depreciationLifeMonths("Yubikey 5 NFC", "Yubico"), 36);
});

test("khấu hao: số tháng đã dùng + giá trị còn lại", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  assert.equal(monthsElapsed(d("2024-01-01"), d("2027-01-01")), 36);
  assert.equal(monthsElapsed(d("2024-01-15"), d("2024-02-14")), 0);
  assert.equal(monthsElapsed(d("2027-01-01"), d("2026-01-01")), 0);
  // Ví dụ: MacBook 1200$, đã dùng 36 tháng -> (1200/60)×(60−36) = 480
  assert.equal(remainingValue(1200, 60, 36), 480);
  assert.equal(remainingValue(1200, 60, 75), 0);
  assert.equal(remainingValue(0, 60, 1), 0);
});
