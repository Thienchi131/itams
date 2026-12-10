// Đưa mọi sequence id (cột @id @default(autoincrement()) = serial/identity)
// trong schema "public" về đúng max(id) hiện có của bảng tương ứng.
//
// Vì sao cần: sau khi nạp dữ liệu từ 1 bản dump (Khôi phục ở Cài đặt >
// Backup & Restore, hoặc nạp backup vào DB local), sequence có thể bị lệch
// thấp hơn max(id) → lần tạo bản ghi mới tiếp theo (AssetHistory, ...) dính
// lỗi "Unique constraint failed on the fields: (`id`)".
//
// - Bảng có dữ liệu: setval(seq, max(id), true)  → id kế tiếp = max + 1.
// - Bảng rỗng:       setval(seq, 1, false)       → id kế tiếp = 1.
// Chỉ đẩy sequence LÊN cho khớp dữ liệu, không đụng vào dữ liệu nào → chạy
// lại bao nhiêu lần cũng an toàn.
//
// Câu lệnh là HẰNG SỐ (không ghép bất kỳ dữ liệu nào từ người dùng); tên
// bảng/cột/sequence đọc từ catalog của Postgres và được quote bằng %I.
export const RESET_SEQUENCES_SQL = `
DO $$
DECLARE
  r record;
  max_id bigint;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT ns.nspname AS sch, seq.relname AS seq_name,
           tbl.relname AS tbl_name, col.attname AS col_name
    FROM pg_class seq
    JOIN pg_namespace ns ON ns.oid = seq.relnamespace
    JOIN pg_depend dep ON dep.objid = seq.oid
                      AND dep.classid = 'pg_class'::regclass
                      AND dep.refclassid = 'pg_class'::regclass
                      AND dep.deptype IN ('a', 'i')
    JOIN pg_class tbl ON tbl.oid = dep.refobjid
    JOIN pg_attribute col ON col.attrelid = tbl.oid AND col.attnum = dep.refobjsubid
    WHERE seq.relkind = 'S' AND ns.nspname = 'public'
  LOOP
    EXECUTE format('SELECT max(%I)::bigint FROM %I.%I', r.col_name, r.sch, r.tbl_name)
      INTO max_id;
    IF max_id IS NULL OR max_id < 1 THEN
      PERFORM setval(format('%I.%I', r.sch, r.seq_name)::regclass, 1, false);
    ELSE
      PERFORM setval(format('%I.%I', r.sch, r.seq_name)::regclass, max_id, true);
    END IF;
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'itams: reset % sequence(s)', n;
END
$$;
`;
