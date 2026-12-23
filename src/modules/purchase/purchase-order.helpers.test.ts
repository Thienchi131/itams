import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeEntryDueAt,
  isEntryOverdue,
  canCancelPurchaseOrder,
  canEditPurchaseOrder,
  formatMoney,
  normalizePurchaseCurrency,
  normalizeSupplyName,
  parsePurchaseLines,
  parseUnitPrice,
  remainingQty,
  statusAfterProgress,
} from "./purchase-order.helpers.ts";

test("sửa/huỷ phiếu theo trạng thái", () => {
  assert.equal(canEditPurchaseOrder("DRAFT"), true);
  assert.equal(canEditPurchaseOrder("ORDERED"), true);
  assert.equal(canEditPurchaseOrder("NEEDS_FIX"), true);
  assert.equal(canEditPurchaseOrder("RECEIVED"), false);
  assert.equal(canEditPurchaseOrder("COMPLETED"), false);
  assert.equal(canEditPurchaseOrder("CANCELLED"), false);
  assert.equal(canCancelPurchaseOrder("DRAFT"), true);
  assert.equal(canCancelPurchaseOrder("ORDERED"), true);
  assert.equal(canCancelPurchaseOrder("RECEIVED"), false);
  assert.equal(canCancelPurchaseOrder("NEEDS_FIX"), false);
});

test("statusAfterProgress: đủ hết mới Hoàn tất, chỉ khi đang RECEIVED", () => {
  assert.equal(remainingQty({ quantity: 5, doneQty: 7 }), 0);
  assert.equal(
    statusAfterProgress("RECEIVED", [
      { quantity: 2, doneQty: 2 },
      { quantity: 3, doneQty: 1 },
    ]),
    "RECEIVED"
  );
  assert.equal(
    statusAfterProgress("RECEIVED", [
      { quantity: 2, doneQty: 2 },
      { quantity: 3, doneQty: 3 },
    ]),
    "COMPLETED"
  );
  assert.equal(statusAfterProgress("RECEIVED", []), "RECEIVED");
  assert.equal(statusAfterProgress("ORDERED", [{ quantity: 1, doneQty: 1 }]), "ORDERED");
});

test("statusAfterProgress: sai lệch tính theo từng dòng", () => {
  // còn dòng bị báo sai -> Cần sửa, dù dòng khác đã nhập đủ
  assert.equal(
    statusAfterProgress("RECEIVED", [
      { quantity: 1, doneQty: 1 },
      { quantity: 2, doneQty: 0, issueNote: "thiếu 1" },
    ]),
    "NEEDS_FIX"
  );
  // hết dòng sai lệch -> quay về chờ kho nhập / hoàn tất
  assert.equal(
    statusAfterProgress("NEEDS_FIX", [
      { quantity: 1, doneQty: 1 },
      { quantity: 2, doneQty: 0, issueNote: null },
    ]),
    "RECEIVED"
  );
  assert.equal(statusAfterProgress("NEEDS_FIX", [{ quantity: 1, doneQty: 1, issueNote: null }]), "COMPLETED");
});

test("parseUnitPrice", () => {
  assert.deepEqual(parseUnitPrice(""), { ok: true, value: null });
  assert.deepEqual(parseUnitPrice("1,250.50"), { ok: true, value: "1250.50" });
  assert.deepEqual(parseUnitPrice(" 1 250 "), { ok: true, value: "1250" });
  assert.deepEqual(parseUnitPrice("-5"), { ok: false });
  assert.deepEqual(parseUnitPrice("1.234"), { ok: false });
  assert.deepEqual(parseUnitPrice("abc"), { ok: false });
});

test("parsePurchaseLines: dòng hợp lệ thiết bị + vật tư", () => {
  const result = parsePurchaseLines(
    JSON.stringify([
      { itemType: "ASSET", modelId: "3", warehouseId: "7", quantity: "2", unitPrice: "999.9", warrantyMonths: "12" },
      { id: 5, itemType: "SUPPLY", supplyName: "  Chuột  Logitech ", unit: "cái", warehouseId: 7, quantity: 10, unitPrice: "" },
    ])
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.lines[0].modelId, 3);
  assert.equal(result.lines[0].warrantyMonths, 12);
  assert.equal(result.lines[0].unitPrice, "999.9");
  assert.equal(result.lines[0].id, null);
  assert.equal(result.lines[1].id, 5);
  assert.equal(result.lines[1].modelId, null);
  assert.equal(result.lines[1].supplyName, "Chuột  Logitech");
  assert.equal(result.lines[1].unitPrice, null);
  assert.equal(result.lines[1].warrantyMonths, null);
});

test("parsePurchaseLines: chặn dữ liệu sai", () => {
  assert.equal(parsePurchaseLines("not json").ok, false);
  assert.equal(parsePurchaseLines("[]").ok, false);
  assert.equal(parsePurchaseLines(JSON.stringify([{ itemType: "ASSET", warehouseId: 1, quantity: 1 }])).ok, false);
  assert.equal(parsePurchaseLines(JSON.stringify([{ itemType: "SUPPLY", supplyName: "Cáp", warehouseId: 1, quantity: 1 }])).ok, false);
  assert.equal(parsePurchaseLines(JSON.stringify([{ itemType: "ASSET", modelId: 1, warehouseId: 1, quantity: 0 }])).ok, false);
  assert.equal(parsePurchaseLines(JSON.stringify([{ itemType: "ASSET", modelId: 1, warehouseId: 1, quantity: 1.5 }])).ok, false);
  assert.equal(parsePurchaseLines(JSON.stringify([{ itemType: "ASSET", modelId: 1, quantity: 1 }])).ok, false);
  assert.equal(parsePurchaseLines(JSON.stringify([{ itemType: "ASSET", modelId: 1, warehouseId: 1, quantity: 1, unitPrice: "x" }])).ok, false);
  assert.equal(parsePurchaseLines(JSON.stringify([{ itemType: "ASSET", modelId: 1, warehouseId: 1, quantity: 1, warrantyMonths: 500 }])).ok, false);
});

test("formatMoney + normalizeSupplyName", () => {
  assert.equal(formatMoney(1234567.5), "1,234,567.50");
  assert.equal(formatMoney("2000"), "2,000");
  assert.equal(formatMoney(null), "—");
  assert.equal(normalizeSupplyName("  Chuột   LOGITECH "), "chuột logitech");
});

test("hạn nhập S/N: 2 ngày kể từ lúc hàng về", () => {
  const from = new Date("2026-12-15T10:00:00Z");
  assert.equal(computeEntryDueAt(from).toISOString(), "2026-12-17T10:00:00.000Z");
});

test("isEntryOverdue: chỉ khoá khi quá hạn + còn thiếu + không bị báo sai lệch", () => {
  const due = new Date("2026-12-17T10:00:00Z");
  const base = { quantity: 3, doneQty: 1, issueNote: null, entryDueAt: due, orderStatus: "RECEIVED" as const };
  const before = new Date("2026-12-17T09:59:59Z");
  const after = new Date("2026-12-17T10:00:01Z");
  assert.equal(isEntryOverdue(base, before), false); // chưa tới hạn
  assert.equal(isEntryOverdue(base, after), true); // quá hạn, còn thiếu 2
  assert.equal(isEntryOverdue({ ...base, doneQty: 3 }, after), false); // đã nhập đủ
  assert.equal(isEntryOverdue({ ...base, issueNote: "thiếu hàng" }, after), false); // đã báo sai lệch
  assert.equal(isEntryOverdue({ ...base, entryDueAt: null }, after), false); // chưa có hạn
  assert.equal(isEntryOverdue({ ...base, orderStatus: "NEEDS_FIX" }, after), true); // dòng khác của phiếu cần sửa
  assert.equal(isEntryOverdue({ ...base, orderStatus: "ORDERED" }, after), false); // hàng chưa về
  assert.equal(isEntryOverdue({ ...base, orderStatus: "CANCELLED" }, after), false);
  assert.equal(isEntryOverdue({ ...base, quantity: 1, doneQty: 1 }, after), false); // dòng đã huỷ phần còn lại
});

test("tiền tệ phiếu order: chỉ nhận mã trong danh sách", () => {
  assert.equal(normalizePurchaseCurrency("aed"), "AED");
  assert.equal(normalizePurchaseCurrency(" BDT "), "BDT");
  assert.equal(normalizePurchaseCurrency(""), null);
  assert.equal(normalizePurchaseCurrency("VND"), "invalid");
  // Phiếu cũ đang mang mã ngoài danh sách -> sửa phiếu vẫn giữ được
  assert.equal(normalizePurchaseCurrency("VND", "VND"), "VND");
});

