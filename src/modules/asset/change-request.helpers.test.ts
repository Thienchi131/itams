import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildChangeSet,
  describeChanges,
  parseChangeSet,
  staleFields,
  type ChangeSnapshot,
} from "./change-request.helpers.ts";

const base: ChangeSnapshot = {
  assetTag: "IT-001",
  serialNumber: "ABC123",
  modelId: 5,
  color: null,
  condition: "Good",
  actualCpu: null,
  actualRam: "8GB",
  actualStorage: null,
  actualScreen: null,
  actualGpu: null,
  note: null,
  hasAdapter: "Có",
  hasCable: "Không",
};

test("đề xuất sửa: chỉ giữ trường khác, S/N viết hoa", () => {
  const r = buildChangeSet(base, { ...base, serialNumber: " abc124 ", actualRam: "16GB", color: "" });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(r.changes, {
    serialNumber: { from: "ABC123", to: "ABC124" },
    actualRam: { from: "8GB", to: "16GB" },
  });
});

test("đề xuất sửa: không đổi gì / thiếu S/N / model sai -> lỗi", () => {
  assert.equal(buildChangeSet(base, { ...base }).ok, false);
  assert.equal(buildChangeSet(base, { ...base, serialNumber: "  " }).ok, false);
  assert.equal(buildChangeSet(base, { ...base, modelId: "abc" }).ok, false);
});

test("đề xuất sửa: đổi model lưu dạng số", () => {
  const r = buildChangeSet(base, { ...base, modelId: "7" });
  assert.equal(r.ok && r.changes.modelId?.to, 7);
});

test("đề xuất sửa: parse bỏ trường lạ, mô tả cũ -> mới, phát hiện lệch", () => {
  const parsed = parseChangeSet({ serialNumber: { from: "A", to: "B" }, hack: { from: 1, to: 2 } });
  assert.deepEqual(Object.keys(parsed), ["serialNumber"]);
  assert.equal(describeChanges({ note: { from: null, to: "x" } }), "Ghi chú: (trống) → x");
  assert.deepEqual(staleFields(base, { serialNumber: { from: "OLD", to: "NEW" } }), ["serialNumber"]);
  assert.deepEqual(staleFields(base, { serialNumber: { from: "ABC123", to: "NEW" } }), []);
});

test("đề xuất sửa: tick phụ kiện -> Có/Không", () => {
  const r = buildChangeSet(base, { ...base, hasAdapter: "", hasCable: "on" });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(r.changes, {
    hasAdapter: { from: "Có", to: "Không" },
    hasCable: { from: "Không", to: "Có" },
  });
});

