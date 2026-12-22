# Release catalogue — migrations 0012 onward

> **Status 2026-09-30:** every migration through **0076** is applied to production
> (verified by schema fingerprint, `supabase/snippets/fingerprint.sql`). This file
> is now the **catalogue** — what each migration does and what it risks — plus the
> release-file index. The procedure actually used for releases is
> [DEPLOYMENT.md → Releasing a change](./DEPLOYMENT.md#releasing-a-change). Two
> things this file used to say are no longer true, and are corrected below:
> merging to `main` does **not** deploy (Vercel is not connected to git), and
> `supabase db push` does **not** work (the stored database password is stale).
>
> **0077–0085** (rows 58–66) were released to production on 2026-10-16 (PR #9).
> **0086–0089** (rows 67–70) were released to production on 2026-11-10 (PR #12);
> backup `pos_backup_20261110`, revert `supabase/snippets/revert-0086-0089.sql`.
> **0090** (row 71) was released to production on 2026-11-10 (PR #11);
> revert `supabase/snippets/revert-0090.sql`.
> **0091–0100** (rows 72–81) were released to production on 2026-12-03 (PR #15);
> backup `pos_backup_20261203`.

It began as the runbook for the batch that came out of the shop's trial run
(branch `claude/post-trial-fixes-a16ecc`, now merged) and has grown one row per
migration since.

ชุดแรกของไฟล์นี้คือ 0012–0037 ที่ออกมาจากการทดลองใช้ ตั้งแต่นั้นมีงานตามมาอีก
หลายชุดจนถึง 0100 ทุกชุดใช้ runbook เดียวกันนี้ และ `release-GO-LIVE.sql` รวม
ไว้ให้หมดแล้ว

## 1. Merge

Through a pull request — `main` is protected (see [AGENTS.md](../AGENTS.md)).
Merging ships nothing: Vercel deploys only when someone runs `vercel deploy`.
Do the database work FIRST (step 2) whenever the new code reads columns or
functions a migration adds — a deploy that lands before its migrations 500s on
every page that reads them.

## 2. Database

~~`npx supabase db push`~~ — fails: the database password the CLI would use is
stale. Apply each `supabase/release-NNNN.sql` through the Supabase MCP
(`execute_sql`, one file per call, so a failure rolls back cleanly), or paste it
into the Dashboard SQL Editor. Each file stamps its own version into
`supabase_migrations.schema_migrations`.

### ขึ้นระบบจริง: ไฟล์เดียวจบ

`supabase/release-GO-LIVE.sql` รวมลำดับที่ 3 ถึง 82 ในตารางข้างล่าง
(`release-0019` … `release-0102` และ `repair-categories-and-services.sql`)
ไว้ในไฟล์เดียว เปิด SQL Editor วางทั้งไฟล์แล้วกด Run ครั้งเดียว

ปลอดภัยเมื่อรันซ้ำ ทดสอบด้วยการรันสองรอบติดกันบนฐานข้อมูลที่มีทุกอย่างครบแล้ว
ไม่มี error และไม่มีอะไรเปลี่ยน ดังนั้นถ้าเคยรันบางไฟล์ไปแล้ว รันทับได้เลย

**ไม่ได้รวมไว้สามอย่าง** — `release-0012-0018.sql` (ชุดแรก ขึ้นไปแล้ว),
`release-0030.sql` (ดัชนี ที่ให้รันแยกก่อนตั้งแต่แรก) และ `storage-policies.sql`
ซึ่งต้องใช้สิทธิ์เจ้าของ `storage.objects` จึงรันรวมกับไฟล์อื่นไม่ได้

ไฟล์นี้สร้างจากไฟล์ต้นทางโดยตรง ไม่ได้แก้เนื้อใน ถ้าต้นทางเปลี่ยนให้สร้างใหม่

### No CLI? Paste the files instead

In this order, from the dashboard → SQL Editor. Each is guarded so that running
it twice changes nothing, and each records its versions in
`supabase_migrations.schema_migrations` so a later `db push` skips them.

| Order | File                                          | Needs                                               |
| ----- | --------------------------------------------- | --------------------------------------------------- |
| 0     | `supabase/release-0030.sql`                   | a normal connection — **run this first, see below** |
| 1     | `supabase/release-0012-0018.sql`              | a normal connection                                 |
| 2     | `supabase/storage-policies.sql`               | **owner of `storage.objects`** — see below          |
| 3     | `supabase/release-0019.sql`                   | a normal connection                                 |
| 4     | `supabase/release-0020.sql`                   | a normal connection                                 |
| 5     | `supabase/release-0021.sql`                   | a normal connection                                 |
| 6     | `supabase/release-0022.sql`                   | a normal connection                                 |
| 7     | `supabase/release-0023.sql`                   | a normal connection                                 |
| 8     | `supabase/release-0024.sql`                   | a normal connection                                 |
| 9     | `supabase/release-0025.sql`                   | a normal connection                                 |
| 10    | `supabase/release-0026.sql`                   | a normal connection                                 |
| 11    | `supabase/release-0027.sql`                   | a normal connection                                 |
| 12    | `supabase/release-0028.sql`                   | a normal connection                                 |
| 13    | `supabase/release-0029.sql`                   | a normal connection                                 |
| 14    | `supabase/release-0031.sql`                   | a normal connection                                 |
| 15    | `supabase/release-0032.sql`                   | a normal connection                                 |
| 16    | `supabase/release-0033.sql`                   | a normal connection                                 |
| 17    | `supabase/release-0034.sql`                   | a normal connection                                 |
| 18    | `supabase/release-0035.sql`                   | a normal connection                                 |
| 19    | `supabase/release-0036.sql`                   | a normal connection                                 |
| 20    | `supabase/release-0037.sql`                   | a normal connection                                 |
| 21    | `supabase/release-0040.sql`                   | a normal connection                                 |
| 22    | `supabase/release-0041.sql`                   | a normal connection                                 |
| 23    | `supabase/release-0042.sql`                   | a normal connection                                 |
| 24    | `supabase/release-0043.sql`                   | a normal connection                                 |
| 25    | `supabase/release-0044.sql`                   | a normal connection                                 |
| 26    | `supabase/release-0045.sql`                   | a normal connection                                 |
| 27    | `supabase/release-0046.sql`                   | a normal connection                                 |
| 28    | `supabase/release-0047.sql`                   | a normal connection                                 |
| 29    | `supabase/release-0048.sql`                   | a normal connection                                 |
| 30    | `supabase/release-0049.sql`                   | a normal connection                                 |
| 31    | `supabase/release-0050.sql`                   | a normal connection                                 |
| 32    | `supabase/release-0051.sql`                   | a normal connection                                 |
| 33    | `supabase/release-0052.sql`                   | a normal connection                                 |
| 34    | `supabase/release-0053.sql`                   | a normal connection                                 |
| 35    | `supabase/release-0054.sql`                   | a normal connection                                 |
| 36    | `supabase/release-0055.sql`                   | a normal connection                                 |
| 37    | `supabase/release-0056.sql`                   | a normal connection                                 |
| 38    | `supabase/release-0057.sql`                   | a normal connection                                 |
| 39    | `supabase/release-0058.sql`                   | a normal connection                                 |
| 40    | `supabase/release-0059.sql`                   | a normal connection                                 |
| 41    | `supabase/release-0060.sql`                   | a normal connection                                 |
| 42    | `supabase/release-0061.sql`                   | a normal connection                                 |
| 43    | `supabase/release-0062.sql`                   | a normal connection                                 |
| 44    | `supabase/release-0063.sql`                   | a normal connection                                 |
| 45    | `supabase/release-0064.sql`                   | a normal connection                                 |
| 46    | `supabase/release-0065.sql`                   | a normal connection                                 |
| 47    | `supabase/release-0066.sql`                   | a normal connection                                 |
| 48    | `supabase/release-0067.sql`                   | a normal connection                                 |
| 49    | `supabase/release-0068.sql`                   | a normal connection                                 |
| 50    | `supabase/release-0069.sql`                   | a normal connection                                 |
| 51    | `supabase/release-0070.sql`                   | a normal connection                                 |
| 52    | `supabase/release-0071.sql`                   | a normal connection                                 |
| 53    | `supabase/release-0072.sql`                   | a normal connection                                 |
| 54    | `supabase/release-0073.sql`                   | a normal connection                                 |
| 55    | `supabase/release-0074.sql`                   | a normal connection                                 |
| 56    | `supabase/release-0075.sql`                   | a normal connection                                 |
| 57    | `supabase/release-0076.sql`                   | a normal connection                                 |
| 58    | `supabase/release-0077.sql`                   | a normal connection                                 |
| 59    | `supabase/release-0078.sql`                   | a normal connection                                 |
| 60    | `supabase/release-0079.sql`                   | a normal connection                                 |
| 61    | `supabase/release-0080.sql`                   | a normal connection                                 |
| 62    | `supabase/release-0081.sql`                   | a normal connection                                 |
| 63    | `supabase/release-0082.sql`                   | a normal connection                                 |
| 64    | `supabase/release-0083.sql`                   | a normal connection                                 |
| 65    | `supabase/release-0084.sql`                   | a normal connection                                 |
| 66    | `supabase/release-0085.sql`                   | a normal connection                                 |
| 67    | `supabase/release-0086.sql`                   | a normal connection                                 |
| 68    | `supabase/release-0087.sql`                   | a normal connection                                 |
| 69    | `supabase/release-0088.sql`                   | a normal connection                                 |
| 70    | `supabase/release-0089.sql`                   | a normal connection                                 |
| 71    | `supabase/release-0090.sql`                   | a normal connection                                 |
| 72    | `supabase/release-0091.sql`                   | a normal connection                                 |
| 73    | `supabase/release-0092.sql`                   | a normal connection                                 |
| 74    | `supabase/release-0093.sql`                   | a normal connection                                 |
| 75    | `supabase/release-0094.sql`                   | a normal connection                                 |
| 76    | `supabase/release-0095.sql`                   | a normal connection                                 |
| 77    | `supabase/release-0096.sql`                   | a normal connection                                 |
| 78    | `supabase/release-0097.sql`                   | a normal connection                                 |
| 79    | `supabase/release-0098.sql`                   | a normal connection                                 |
| 80    | `supabase/release-0099.sql`                   | a normal connection                                 |
| 81    | `supabase/release-0100.sql`                   | a normal connection                                 |
| 82    | `supabase/release-0101.sql`                   | a normal connection                                 |
| 83    | `supabase/release-0102.sql`                   | a normal connection                                 |
| 84    | `supabase/repair-categories-and-services.sql` | a normal connection                                 |

`release-0019.sql` is separate because 0019 was written after the first file had
already been handed over. If nothing has been run yet, running all eighty-two in order
is still correct.

`release-0030.sql` is numbered 0 because it is the one file that is urgent and
depends on nothing: it adds the missing indexes that make the live site slow, it
creates no table and changes no data, and every statement in it is skipped when
its table is not in the database yet. Run it on its own, today, whatever else has
or has not been run. It is safe to run again afterwards in numerical order.

The last step is a one-time DATA repair, not schema. It folds every ชนิดสินค้า that
products actually use into `product_categories` (so a product whose category was
never on the list can be sold again), and moves the `service_items` list into
`stock` as งานบริการ products for every shop — Book งาน picks product names from
stock only now, so a service that is not a stock row cannot be selected. Read
`supabase/check-orphan-categories.sql` first; it is read-only and tells you what
step 4 is about to change.

Use these OR the CLI above, not both — though running both would be harmless.

`supabase/config.toml` currently carries the LOCAL stack id
(`project_id = "branch-porting-performance-e58d15"`); `link` rewrites it. Do not
commit that rewrite unless you mean to.

What each one does. All are additive — no column is dropped and no row is
deleted. Only 0019 rewrites anything in place, and only to fill in a new column:

| Migration                             | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Risk                                                                                                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0012_post_trial_permissions`         | Adds nav `customers` and capabilities `list.delete`, `list.restore`, `customers.edit`; grants `stock.export` to หัวหน้าช่าง. Replaces `reset_permissions_to_defaults()`. Rows are inserted as deltas (`on conflict do nothing`), so permissions an admin re-toggled during the trial survive.                                                                                                                                                                  | Low                                                                                                                                                                                                                                                               |
| `0013_ticket_soft_delete`             | `tickets.deleted_at` / `deleted_by`, a partial index, and a trigger enforcing `list.delete` / `list.restore`.                                                                                                                                                                                                                                                                                                                                                  | Low. Brief `ACCESS EXCLUSIVE` lock while the columns are added.                                                                                                                                                                                                   |
| `0014_expense_attachments`            | Private `expense-attachments` storage bucket, `expense_attachments` table + RLS, three policies on `storage.objects`.                                                                                                                                                                                                                                                                                                                                          | **See the storage caveat below.**                                                                                                                                                                                                                                 |
| `0015_ticket_item_interested`         | `ticket_items.interested` / `interested_price`, and `save_ticket_children` writes them.                                                                                                                                                                                                                                                                                                                                                                        | Low                                                                                                                                                                                                                                                               |
| `0016_option_manage_capability`       | Capability `options.manage` (admin only). Replaces the reset function again.                                                                                                                                                                                                                                                                                                                                                                                   | Low                                                                                                                                                                                                                                                               |
| `0017_ticket_lock`                    | `tickets.locked`, a trigger, `save_ticket_children` refuses a locked ticket, capability `list.unlock`.                                                                                                                                                                                                                                                                                                                                                         | Low                                                                                                                                                                                                                                                               |
| `0018_ticket_attachments`             | Private `ticket-attachments` storage bucket, `ticket_payments.attachments`, and `save_ticket_children` writes the slips.                                                                                                                                                                                                                                                                                                                                       | **Same storage caveat as 0014.**                                                                                                                                                                                                                                  |
| `0019_expense_doc_no`                 | `expenses.doc_no` (เลขที่เอกสาร POS-LPG-6908001), a unique index, `next_expense_doc_no()`, and a BEFORE INSERT trigger that issues the number. Backfills existing expenses per shop per month, oldest first.                                                                                                                                                                                                                                                   | Low. Writes `doc_no` on every existing expense row once.                                                                                                                                                                                                          |
| `0020_service_visits`                 | `service_visits` + `service_visit_points` for ใบเซอร์วิส, their RLS policies, and `save_service_visit()`. Two new tables; nothing existing is touched.                                                                                                                                                                                                                                                                                                         | Low. Purely additive.                                                                                                                                                                                                                                             |
| `0021_service_film_product`           | ใบเซอร์วิส records the film as one `service_visits.film_product` (ชื่อสินค้า) instead of ประเภท/ความหนา/รหัสสี — each SKU states its thickness in the name. Carries the three old columns forward before dropping them, replaces `save_service_visit()`, and drops the `stock.film_*` columns that only ever existed in development.                                                                                                                           | Low. Additive then narrowing; no visit loses its film.                                                                                                                                                                                                            |
| `0022_extras_after_lock`              | ใบงานที่ปิดงานแล้วยังแก้ ข้อมูลเพิ่มเติม ได้: `enforce_ticket_lock` lets an update through when `extras` is the only column that moved, and `save_ticket_extras()` is the one write path the app uses for it. Everything else on a locked ticket stays frozen.                                                                                                                                                                                                 | Low. Narrows the lock; adds one function.                                                                                                                                                                                                                         |
| `0023_insurance`                      | ประกันเป็นบันทึกของตัวเอง: `insurance_plans` (ตารางราคา), `insurance_policies` (หนึ่งแถวต่อการขาย เก็บสำเนาของแผน) และ `insurance_claims`, พร้อม `save_insurance_policy()`. ย้ายรายการ ประกัน ที่อยู่ใน `ticket_items` เดิมมาเป็นกรมธรรม์แล้วลบทิ้ง และตัดครึ่งประกันออกจาก `save_ticket_extras`.                                                                                                                                                              | ปานกลาง — ยอดรวมของใบงานที่เคยมีบรรทัดประกันจะลดลง และไปนับเป็นรายได้ประกันตามวันที่เดิมแทน                                                                                                                                                                       |
| `0024_revenue_report`                 | `ticket_documents` — บันทึกว่าออกใบเสร็จ/ใบกำกับภาษี/ใบเสนอราคาให้ใครแล้ว (หนึ่งแถวต่อชนิดเอกสารต่อใบงาน พิมพ์ซ้ำไม่นับใหม่) พร้อม `record_ticket_document()` และเปิดเมนู `revenue` ให้ admin/exec.                                                                                                                                                                                                                                                            | ต่ำ. เพิ่มล้วน — ประวัติเริ่มนับจากวันที่รัน ไม่มีข้อมูลย้อนหลัง                                                                                                                                                                                                  |
| `0025_stock_integrity`                | `apply_stock_deltas()` — ให้ฐานข้อมูลบวกลบจำนวนสต็อกเอง แทนที่จะอ่านมาคำนวณในเบราว์เซอร์แล้วเขียนทับ (บันทึกพร้อมกันสองคนแล้วตัวเลขหาย) และ unique index (สาขา, ชื่อสินค้า) — ข้ามพร้อม NOTICE ถ้ายังมีชื่อซ้ำ                                                                                                                                                                                                                                                 | ต่ำ. เพิ่ม function + index; ไม่แก้ข้อมูลเดิม                                                                                                                                                                                                                     |
| `0026_stock_ledger`                   | `stock_movements` — สมุดบัญชีสต็อก ทุกการเคลื่อนไหวพร้อมจำนวนก่อน/หลัง อ้างสินค้าด้วย id, `move_stock()` / `count_stock()` ที่ย้ายของและลงบัญชีในคำสั่งเดียว, `withdrawals` ได้คอลัมน์ตัดสินใจ และ capability `stock.approveWithdraw`                                                                                                                                                                                                                          | ต่ำ. เพิ่มล้วน — สมุดบัญชีเริ่มนับจากวันที่รัน                                                                                                                                                                                                                    |
| `0027_stock_batches`                  | `stock_batches` — รับของแต่ละรอบเป็นล็อตของตัวเอง พร้อมผู้ขาย/เลขที่ใบส่งของ, `stock_movement_batches` เก็บว่าตัดจากล็อตไหนราคาเท่าไหร่, `receive_stock()` และ `move_stock()` ตัดแบบ FIFO พร้อมคิดต้นทุน, `stock.cost` กลายเป็นค่าเฉลี่ยถ่วงน้ำหนักที่คำนวณเอง                                                                                                                                                                                                 | ปานกลาง — ของที่มีอยู่กลายเป็น "ล็อตยกมา" ล็อตเดียว และ `cost` เลิกพิมพ์เอง                                                                                                                                                                                       |
| `0028_stock_transfer`                 | `transfer_stock()` — โอนสต็อกระหว่างสาขาเป็นการกระทำเดียว ตัด FIFO ที่ต้นทาง แล้วสร้างล็อตปลายทางด้วยต้นทุนเดิม ลงสมุดบัญชีทั้งสองฝั่ง                                                                                                                                                                                                                                                                                                                         | ต่ำ. เพิ่ม function อย่างเดียว                                                                                                                                                                                                                                    |
| `0029_film_price_per_shop`            | `film_price_matrix.shop_id` — ราคาฟิล์ม/กันรอย ตั้งแยกรายสาขาได้ NULL = ราคากลางใช้ทุกสาขา เดิมมีราคาเดียวใช้ร่วมกันทุกสาขา แก้ของสาขาหนึ่งแล้วอีกสี่สาขาเปลี่ยนตามโดยไม่มีใครรู้                                                                                                                                                                                                                                                                              | ต่ำ. เพิ่มคอลัมน์ที่เป็น NULL ได้ แถวเดิมเป็นราคากลางทั้งหมด                                                                                                                                                                                                      |
| `0030_hot_path_indexes`               | ดัชนีของตารางลูก (ticket_items / ticket_payments / order_items …) และคอลัมน์ที่ใช้เรียงลำดับ — ตารางชุดแรกไม่เคยมีดัชนีเลยนอกจาก primary key หน้าที่แสดงรายการใบงานจึงสแกนตารางลูกทั้งตารางหนึ่งรอบต่อใบงานหนึ่งใบ วัดที่ 2,000 ใบงาน: 4,033 ms → 25 ms                                                                                                                                                                                                        | ต่ำมาก. เพิ่มดัชนีอย่างเดียว ไม่แตะข้อมูล                                                                                                                                                                                                                         |
| `0031_ticket_revenue_kind`            | `tickets.revenue_kind` — ใบงานเป็น "รายได้" หรือ "รับแทน" ใบงานที่รับเงินแทน Finnix จะไม่ถูกนับเป็นยอดขายทั้งบนแดชบอร์ดและโมดูลรายได้ แต่ไปขึ้นเป็น "เงินรอคืน Finnix" แทน ใบงานเดิมทั้งหมดเป็น "รายได้" ตามค่าตั้งต้น                                                                                                                                                                                                                                         | ต่ำ. เพิ่มคอลัมน์ที่มีค่าตั้งต้น ไม่แตะข้อมูลเดิม                                                                                                                                                                                                                 |
| `0032_expense_paid_for_finnix`        | `expenses.expense_kind` — ค่าใช้จ่ายเป็นของสาขา หรือ "จ่ายแทน" Finnix รายการที่จ่ายแทนจะไม่ถูกนับเป็นค่าใช้จ่ายทั้งบนแดชบอร์ดและโมดูลบัญชี แต่ไปขึ้นเป็น "เงินรอรับคืน Finnix" แทน เงินสดย่อยยังหักตามจริงเพราะเงินออกจากลิ้นชักจริง                                                                                                                                                                                                                           | ต่ำ. เพิ่มคอลัมน์ที่มีค่าตั้งต้น ไม่แตะข้อมูลเดิม                                                                                                                                                                                                                 |
| `0033_permission_coverage`            | จัดการสิทธิ์ครอบคลุมทุกโมดูลและทุกการ์ด — เพิ่มสิทธิ์การ์ดประกันใกล้หมดอายุ (ตั้งต้นเปิดให้ทุกบทบาท จึงไม่มีใครเห็นอะไรหายไป) และเขียน `reset_permissions_to_defaults()` ใหม่ให้มีทุกคีย์ครบ                                                                                                                                                                                                                                                                   | ต่ำ. ไม่ลบสิทธิ์เดิม                                                                                                                                                                                                                                              |
| `0034_manage_shops`                   | `save_shop()` — เพิ่มสาขาใหม่/แก้ชื่อสาขาได้จากหน้าจัดการสิทธิ์ ตรวจสิทธิ์แอดมินในฐานข้อมูลเอง ไม่ใช่แค่ซ่อนปุ่ม และไม่มีการลบสาขาเพราะทุกใบงาน/เอกสารอ้างอิงอยู่                                                                                                                                                                                                                                                                                              | ต่ำ. เพิ่ม function อย่างเดียว                                                                                                                                                                                                                                    |
| `0035_vat_registered_shop`            | `shop_info.vat_registered` — ออกใบกำกับภาษีได้เฉพาะสาขาที่จดทะเบียนภาษีมูลค่าเพิ่ม (ตั้งค่าเริ่มต้น: เชียงใหม่สาขาเดียว) สาขาอื่นออกได้แค่ใบเสนอราคาและใบเสร็จรับเงิน ติ๊กเปิด/ปิดได้เองในหน้าจัดการสิทธิ์                                                                                                                                                                                                                                                     | ต่ำ. เพิ่มคอลัมน์ที่มีค่าตั้งต้น false                                                                                                                                                                                                                            |
| `0036_order_doc_no`                   | เลขที่ PO ออกโดยฐานข้อมูล WS-CM-0092 เรียงต่อกันต่อสาขา — ของเดิมเป็นเลขสุ่มสี่หลักที่ซ้ำกันได้ และเมื่อซ้ำจะเขียนทับ PO ใบเดิมทั้งใบ พร้อมแก้เลขย้อนหลังให้ใบที่ใช้เลขสุ่มไปแล้ว                                                                                                                                                                                                                                                                              | ต่ำ. เปลี่ยนเฉพาะใบที่เป็น WS-NEW-% ถ้าไม่มีก็ไม่ทำอะไร                                                                                                                                                                                                           |
| `0037_wholesale_status_capability`    | สิทธิ์ใหม่ "ขายส่ง: เปลี่ยนสถานะ PO" ตั้งต้นเปิดให้ทุกบทบาทที่เคยทำได้ จึงไม่มีใครเสียสิทธิ์ และเขียน `reset_permissions_to_defaults()` ใหม่ให้มีคีย์ครบ                                                                                                                                                                                                                                                                                                       | ต่ำ. ไม่ลบสิทธิ์เดิม                                                                                                                                                                                                                                              |
| `0040_order_soft_delete`              | ลบ PO ขายส่งได้ — แบบย้ายเข้าถังขยะ เดิมโมดูลขายส่งไม่มีการลบเลย PO ที่เปิดผิดจึงค้างอยู่ในรายการตลอดไป PO ที่ลบยังเก็บเลขที่ไว้ (ไม่ถูกแจกซ้ำ) เก็บรายการ/การคืนของ/การรับเงินไว้ครบ และคืนสินค้าเข้าสต็อกให้ กู้คืนได้จากถังขยะ พร้อมสิทธิ์ใหม่ "ขายส่ง: ลบ PO" (ตั้งต้น แอดมิน/ผู้บริหาร/พนักงานขาย) และ "ขายส่ง: กู้คืน PO จากถังขยะ" (ตั้งต้น แอดมิน/ผู้บริหาร)                                                                                           | ต่ำ. เพิ่มคอลัมน์ที่เป็น NULL ได้ ไม่แตะข้อมูลเดิม                                                                                                                                                                                                                |
| `0041_claim_visit_dates`              | ใบเคลมประกันมีวันรับรถ/ส่งมอบรถ พร้อมเวลา เป็นของตัวเอง เดิมใบเคลมพิมพ์วันที่ของใบงานเดิม (วันที่ติดฟิล์ม ซึ่งอาจเป็นปีก่อน) เพราะการเคลมไม่มีวันที่ของตัวเองเลย ตอนนี้เก็บวันและเวลาที่ลูกค้าเอารถเข้ามาจริง ส่วนวันที่ติดตั้งเดิมยังพิมพ์อยู่ในบรรทัดของตัวเองที่ระบุชัดว่าเป็นงานเดิม การเคลมที่บันทึกไว้ก่อนหน้านี้เว้นว่างไว้ ไม่เดาให้                                                                                                                   | ต่ำ. เพิ่มคอลัมน์ที่เป็น NULL ได้ ไม่แตะข้อมูลเดิม                                                                                                                                                                                                                |
| `0042_branch_compare_widget`          | สิทธิ์ใหม่ "การ์ดเปรียบเทียบรายสาขา" — การ์ดใหม่บนแดชบอร์ดที่วางทุกสาขาเทียบกันในตารางเดียว (ยอดขาย/ค่าใช้จ่าย/คงเหลือ/งาน/ค้างรับ/ค้างจ่าย/รอคืน Finnix) เดิมดูได้แค่ทีละสาขาหรือแบบรวม ตั้งต้นตามสิทธิ์ "ดูข้อมูลทุกสาขา" ที่มีอยู่แล้ว จึงไม่มีใครเห็นอะไรเพิ่มโดยไม่ตั้งใจ                                                                                                                                                                                 | ต่ำ. เพิ่มสิทธิ์อย่างเดียว ไม่แตะข้อมูล                                                                                                                                                                                                                           |
| `0043_money_accounts`                 | ทะเบียนแหล่งเงิน — `money_accounts` (ที่เก็บเงินของแต่ละสาขา พร้อมยอดตั้งต้นและวันที่ยอดนั้นเป็นจริง แก้ไขได้), `money_transfers` (โอน/ฝากเงินระหว่างแหล่งเงิน รวมถึงเงินที่ออกไปโดยไม่เป็นค่าใช้จ่าย เช่น คืนเงินสำรองจ่ายกรรมการ) และ `money_reconciliations` (บันทึกยอดที่นับได้จริงเทียบกับยอดระบบ) สร้างบัญชีตั้งต้นให้ทุกสาขาจากแหล่งเงินเดิม และคัดลอกการเติมเงินสดย่อยเป็นรายการโอน                                                                    | ต่ำ. เพิ่มตารางใหม่ ไม่แตะข้อมูลเดิม ยอดตั้งต้นเริ่มที่ 0 จนกว่าร้านจะกรอก                                                                                                                                                                                        |
| `0044_money_module`                   | สิทธิ์เมนูใหม่ `money` สำหรับโมดูล การจัดการเงิน/บัญชี — หน้าจอตั้งยอดตั้งต้น บันทึกโอน/ฝากเงิน และกระทบยอดกับเงินจริง ตั้งต้นเปิดให้แอดมินกับผู้บริหารเท่านั้น ไม่มีใครได้สิทธิ์เพิ่มจากเดิมเพราะหน้าจอนี้เพิ่งมี พร้อมเปลี่ยนชื่อเมนู บัญชี/ค่าใช้จ่าย เป็น ค่าใช้จ่าย (ชื่อเมนูเท่านั้น คีย์สิทธิ์เดิมไม่เปลี่ยน)                                                                                                                                           | ต่ำ. เพิ่มสิทธิ์อย่างเดียว ไม่แตะข้อมูล                                                                                                                                                                                                                           |
| `0045_wholesale_delivery_and_returns` | `orders.delivered_at` และ `order_returns.returned_at` — วันที่ที่ยอดขายส่งต้องใช้ ขายส่งส่งของก่อนแล้วได้เงินทีหลัง วันส่งของจึงเป็นวันที่รับรู้รายได้ ตั้งเมื่อออกใบส่งของ และวันรับคืนเป็นวันที่ลดยอดขาย พร้อมแก้ `save_order_children` ที่เดิมประทับวันที่บันทึก PO ทับวันที่จริงของทุกการรับเงินและการปรับราคา และแก้ `save_shop` ให้สาขาที่เพิ่มใหม่ได้แหล่งเงินตั้งต้นและ `shop_info` ด้วย พร้อมเติมย้อนหลังให้สาขาที่เพิ่มหลัง 0043 (เช่น Finnix North) | ต่ำ. เพิ่มคอลัมน์ที่เป็น NULL ได้หรือมีค่าตั้งต้น ไม่แตะข้อมูลเดิม PO เดิมยังไม่มีวันส่งของจนกว่าจะระบุ                                                                                                                                                           |
| `0046_backfill_delivered_at`          | เติม `orders.delivered_at` ย้อนหลังด้วยวันที่สร้าง PO เฉพาะใบที่สถานะเป็น จัดส่งแล้ว / ค้างชำระ / ปิดงานแล้ว และยังไม่มีวันส่งของ ใบที่ยังอยู่ที่ รออนุมัติราคา หรือ รอจัดส่ง ไม่ถูกแตะ                                                                                                                                                                                                                                                                        | **ปานกลาง — อ่านหมายเหตุ.** วันที่สร้าง PO ไม่ใช่วันส่งของจริง เป็นวันที่ใกล้เคียงที่สุดที่แถวเหล่านั้นมี ถ้าไม่เติม ใบเหล่านั้นจะไม่ถูกนับเป็นยอดขายเลย                                                                                                          |
| `0047_sales_people`                   | ตาราง `sales_people` (พนักงานขายรายสาขา พร้อมเบอร์โทร) และ `orders.sales_by` เก็บชื่อคนขายของแต่ละ PO เอกสารขายส่งของสาขาที่มีทีมขายจะขึ้นหัวเป็นชื่อร้าน + เบอร์ของ sale คนที่ออกเอกสาร และเซ็นชื่อให้อัตโนมัติ สาขาที่ไม่มีทีมขายยังใช้หัวเอกสารแบบเดิม                                                                                                                                                                                                      | ต่ำ. เพิ่มตารางและคอลัมน์ที่มีค่าตั้งต้น PO เดิมขึ้นว่า ไม่ระบุ ไม่เดาให้                                                                                                                                                                                         |
| `0048_wholesale_cheque_payments`      | การรับเงินขายส่งแยกเป็นสามเหตุการณ์: แจ้งแล้ว → รับเงินแล้ว → เด้ง พร้อมเลขที่เช็ค ธนาคาร และวันที่หน้าเช็ค **หนี้จะถูกตัดเมื่อยืนยันว่าเงินเข้าจริงเท่านั้น** และการ์ดเงินอยู่ที่ไหนบ้างนับตามวันที่เงินเข้า ไม่ใช่วันที่รับเช็ค เพิ่มสิทธิ์ `ขายส่ง: ยืนยันเงินเข้า` ให้แอดมินกับผู้บริหาร sale บันทึกและแจ้งได้แต่ยืนยันไม่ได้                                                                                                                              | ปานกลาง. รายการรับเงินที่มีอยู่เดิมถูกเติมเป็น รับเงินแล้ว ทั้งหมด ตัวเลขจึงไม่ขยับ แต่ **รายการที่บันทึกหลังจากนี้จะไม่ถูกนับเป็นเงินจนกว่าจะกดยืนยัน** ต้องบอกแอดมินก่อนขึ้นระบบ ไม่งั้นจะดูเหมือนยอดชำระหาย                                                    |
| `0049_order_payment_uid_unique`       | uid ของการรับเงินใน PO เดียวกันต้องไม่ซ้ำ ปิดช่องโหว่ที่ payload ส่ง uid เดิมสองครั้งแล้วแถวปลอมได้สถานะ **รับเงินแล้ว** ติดมาด้วย โดยไม่ต้องมีสิทธิ์ `ขายส่ง: ยืนยันเงินเข้า`                                                                                                                                                                                                                                                                                 | ต่ำ. เพิ่ม unique index อย่างเดียว ถ้ามี uid ซ้ำค้างอยู่สคริปต์จะหยุดและบอกว่า PO ไหน โดยไม่แตะข้อมูล                                                                                                                                                             |
| `0050_order_due_date`                 | เพิ่ม `orders.due_at` — กำหนดชำระเงินของ PO พิมพ์ลงในใบแจ้งหนี้และใบส่งของ เว้นว่างได้ถ้ายังไม่ได้ตกลงวันกัน เอกสารก็จะไม่พิมพ์บรรทัดนี้                                                                                                                                                                                                                                                                                                                       | ต่ำ. เพิ่มคอลัมน์ที่เป็น null ได้ PO เดิมไม่มีวันกำหนดชำระ และไม่มีตัวเลขไหนขยับ                                                                                                                                                                                  |
| `0051_adjustment_approval`            | การปรับราคาต้องให้ผู้บริหารอนุมัติ เหมือนการเสนอราคาต่ำกว่ามาตรฐาน **รายการที่ยังไม่อนุมัติจะยังไม่ลดยอดเรียกเก็บ** และขึ้นนับในการ์ดรอการอนุมัติบนแดชบอร์ด ใช้สิทธิ์ `ขายส่ง: อนุมัติ/ปฏิเสธราคา` ตัวเดิม                                                                                                                                                                                                                                                     | ปานกลาง. รายการปรับราคาเดิมถูกเติมเป็น อนุมัติแล้ว ตัวเลขจึงไม่ขยับ แต่ **รายการที่บันทึกหลังจากนี้จะไม่ลดยอดจนกว่าจะมีคนอนุมัติ** ต้องบอกทีมก่อน                                                                                                                 |
| `0052_price_decision_trail`           | อนุมัติ/ปฏิเสธราคาบันทึกว่าใครตัดสินใจและเมื่อไหร่ และ**ล็อกการเปลี่ยนสถานะ PO ที่ฐานข้อมูล** ไม่ใช่แค่ที่หน้าจอ คนที่ไม่มีสิทธิ์ยิงตรงเข้า API ก็เปลี่ยนไม่ได้                                                                                                                                                                                                                                                                                                | ต่ำ. เพิ่มคอลัมน์ที่มีค่าตั้งต้น และ trigger ที่ปล่อยผ่านทุกการแก้ไขที่ไม่ได้แตะสถานะ                                                                                                                                                                             |
| `0053_sales_people_manage`            | รัดสิทธิ์การแก้ไขรายชื่อพนักงานขายให้ต้องมี `options.manage` และเปิดทางให้ใส่ชื่อ/เบอร์โทรจากหน้า PO ได้                                                                                                                                                                                                                                                                                                                                                       | ต่ำ. เปลี่ยนเฉพาะนโยบายการเขียน ข้อมูลเดิมไม่ขยับ                                                                                                                                                                                                                 |
| `0054_wholesale_stock_events`         | **สต๊อกขายส่งตัดตอนสถานะเป็นจัดส่งแล้ว ไม่ใช่ตอนบันทึก PO** และของกลับเข้าชั้นเมื่อยืนยันว่าได้รับคืนจริงเท่านั้น เพิ่มช่องหมายเหตุของ PO ด้วย                                                                                                                                                                                                                                                                                                                 | ปานกลาง. PO ที่ส่งของไปแล้วและรายการคืนที่มีอยู่เดิม ถูกประทับว่า "จัดการแล้ว" สต๊อกจึงไม่ขยับย้อนหลัง แต่ **ตั้งแต่นี้ไป การบันทึก PO จะไม่ตัดสต๊อกอีก** ต้องกดออกใบส่งของ และรายการคืนต้องกดยืนยันรับของ ไม่งั้นสต๊อกจะไม่เดิน                                  |
| `0055_delivery_evidence`              | **เปลี่ยนเป็น "จัดส่งแล้ว" ต้องกรอกข้อมูลการจัดส่ง และแนบไฟล์อย่างน้อยหนึ่งไฟล์** บังคับที่ฐานข้อมูล ไม่ใช่แค่ที่ฟอร์ม เพิ่ม bucket `wholesale-attachments`                                                                                                                                                                                                                                                                                                    | ปานกลาง. PO ที่อยู่ในสถานะจัดส่งแล้วอยู่เดิม ไม่ถูกแตะและไม่ถูกถามหาหลักฐานย้อนหลัง แต่ **ตั้งแต่นี้ไป จะกดออกใบส่งของโดยไม่กรอกข้อมูลและแนบไฟล์ไม่ได้** และ **ต้องสร้าง policy ของ bucket ใหม่ตาม `supabase/storage-policies.sql` ด้วย** ไม่งั้นแนบไฟล์ไม่ได้เลย |
| `0056_petty_cash_transfers`           | **ปุ่มเติมเงินสดย่อยในหน้าค่าใช้จ่าย บันทึกเป็นการโอนเข้าบัญชีเงินสดย่อยด้วย** และถามว่าเงินมาจากไหน ก่อนหน้านี้ปุ่มนี้ไม่ถึงยอดเงินเลยตั้งแต่ 0043                                                                                                                                                                                                                                                                                                            | ปานกลาง. ยอดเงินสดย่อยจะเริ่มถูกต้องสำหรับการเติมครั้งใหม่ ส่วน **การเติมที่ตกหล่นก่อนหน้านี้จะขึ้นเป็นรายการที่หน้าการจัดการเงิน/บัญชี ต้องเข้าไปกดนำเข้าหรือ "โอนไว้เองแล้ว" ทีละรายการ** — ไม่คัดลอกให้อัตโนมัติ เพราะบางก้อนอาจคีย์เป็นการโอนไว้เองแล้ว       |
| `0057_order_sales_attribution`        | **ยอดขายของ PO เป็นของเซลล์ที่เลือก และบันทึกว่าใครเปิด PO** สาขาที่มีพนักงานขายต้องเลือกเซลล์ก่อนบันทึก PO ใหม่ เปิดแทนกันได้ ยอดยังเป็นของเซลล์                                                                                                                                                                                                                                                                                                              | ต่ำ. PO เก่าไม่ถูกแตะ ยังแก้ไขได้แม้ไม่มีเซลล์ ตั้งแต่นี้ไป PO ใหม่ของ Finnix North ต้องเลือกโหน่งหรือเคนก่อนบันทึก                                                                                                                                               |
| `0058_alerts`                         | **การแจ้งเตือน** — ตารางจำว่ารับทราบหน้าต่างสรุปแล้ววันไหน และผูกเซลล์กับบัญชีเข้าระบบ                                                                                                                                                                                                                                                                                                                                                                         | ต่ำ. ไม่แตะข้อมูลเดิม หลังขึ้นระบบให้ผูกบัญชีของโหน่ง/เคนที่หน้า PO ไม่งั้นเซลล์จะเห็นกำหนดชำระของทั้งสาขา                                                                                                                                                        |
| `0059_service_visit_claims`           | **เคลมประกันผ่านการเซอร์วิส** — การเคลมผูกกับการเซอร์วิสครั้งที่ใช้ประกัน บันทึกพร้อมกันในครั้งเดียว ระบบตรวจว่าเป็นประกันของรถคันนั้น อยู่ในช่วงคุ้มครอง และชิ้นไม่เกินที่เหลือ; เพิ่มการเคลมแยกจากส่วนประกันไม่ได้แล้ว                                                                                                                                                                                                                                       | ต่ำ. การเคลมเดิมอยู่ครบและยังนับหักชิ้นตามเดิม ต้องขึ้นโค้ดชุดนี้พร้อมกัน เพราะหน้าประกันแบบเดิมจะบันทึกการเคลมไม่ได้หลังรันไฟล์นี้                                                                                                                               |
| `0060_ticket_payment_date`            | **วันที่รับเงินของใบงานไม่ถูกเขียนทับเป็นวันนี้อีก** — ใบงานมีช่อง "วันที่รับเงิน" ต่อรายการ และรายการรับเงินมี uid ประจำตัว ถ้าการบันทึกไม่ได้ส่งวันที่มา ระบบใช้วันที่เดิมของรายการนั้นแทนวันที่ปัจจุบัน                                                                                                                                                                                                                                                     | ต่ำ. ข้อมูลเดิมไม่ถูกแก้ วันที่ที่บันทึกไว้แล้วยังอยู่ตามเดิม ต้องขึ้นโค้ดชุดนี้พร้อมกันเพื่อให้พนักงานแก้วันที่ได้จากหน้าใบงาน                                                                                                                                   |
| `0061_activity_log`                   | **ประวัติการใช้งานทั้งระบบ** — ทุกการสร้าง แก้ไข ลบ ถูกบันทึกโดย trigger ว่าใครทำ เมื่อไหร่ ค่าเดิมคืออะไร ชุดรายการที่ลบแล้วเขียนใหม่ทุกครั้ง (รายการในใบงาน/PO, จุดตรวจเซอร์วิส, ตัวเลือก, สาขาของผู้ใช้) บันทึกเป็นบรรทัดเดียวต่อการบันทึก และไม่บันทึกเมื่อไม่มีอะไรเปลี่ยน; อ่านได้เฉพาะแอดมิน แก้/ลบไม่ได้                                                                                                                                               | ต่ำ. ไม่แก้ข้อมูลเดิม ประวัติเริ่มนับจากตอนรันไฟล์ ย้อนหลังไม่ได้ ทุกการบันทึกเขียนเพิ่มหนึ่งแถวขึ้นไป ตารางจะโตตามการใช้งาน ยังไม่มีการลบประวัติเก่าอัตโนมัติ                                                                                                    |
| `0062_pay_to_account`                 | **บัญชีรับชำระบนใบแจ้งหนี้และใบเสนอราคา** — PO และใบงานเก็บแหล่งเงินที่ให้ลูกค้าโอนเข้า (ต้องเป็นของสาขาเดียวกัน ตรวจด้วย trigger) พิมพ์ลงใบแจ้งหนี้ขายส่งและใบเสนอราคา                                                                                                                                                                                                                                                                                        | ต่ำ. ไม่แก้ข้อมูลเดิม เอกสารที่ไม่ได้เลือกบัญชีพิมพ์เหมือนเดิม ควรใส่ชื่อธนาคารและเลขบัญชีของแหล่งเงินแต่ละอันที่ การจัดการเงิน/บัญชี ก่อนใช้                                                                                                                     |
| `0063_order_customer_note`            | **หมายเหตุ 2 แบบบน PO** — `customer_note` ใหม่ พิมพ์ลงเอกสารลูกค้าทุกใบ ส่วน `note` เดิมเป็นหมายเหตุสำหรับร้าน ไม่พิมพ์                                                                                                                                                                                                                                                                                                                                        | ต่ำ. ไม่แก้ข้อมูลเดิม หมายเหตุที่มีอยู่ยังเป็นของร้านเหมือนเดิม                                                                                                                                                                                                   |
| `0064_one_money_list`                 | **การชำระเงิน / แหล่งเงิน เป็นรายการเดียว** — ชื่อแหล่งเงินห้ามซ้ำในสาขา, เปลี่ยนชื่อแล้วเก็บชื่อเดิมเป็นชื่อจับคู่อัตโนมัติ, เช็คในขายส่งเป็นช่อง `is_cheque` ของตัวเอง หน้าจอทุกโมดูลเลือกวิธีชำระ/จ่ายจากจากแหล่งเงินของสาขา                                                                                                                                                                                                                                | ปานกลาง. **ถ้ามีแหล่งเงินชื่อซ้ำในสาขาเดียวกัน ไฟล์จะหยุดและบอกชื่อ** ต้องแก้ชื่อก่อน รายการเดิมไม่ถูกแก้ ควรตั้งชื่อแหล่งเงินให้อ่านรู้เรื่องก่อนใช้ เพราะพนักงานเลือกทุกวันและพิมพ์บนใบเสร็จ                                                                    |
| `0065_legacy_stock_stamps`            | **ของเก่าที่ 0054 ตกหล่น** — PO ที่ระบบเก่าตัดสต๊อกไปแล้ว (รวมสถานะสุดท้ายที่ร้านตั้งชื่อเอง เช่น เสร็จสิ้น) ถูกบันทึกว่าตัดแล้ว และการรับคืนเก่าได้ uid ของตัวเอง                                                                                                                                                                                                                                                                                             | ต่ำ. แตะเฉพาะแถวที่ยังไม่ได้ตั้ง ไม่แก้จำนวนหรือสต๊อก ถ้าไม่รันไฟล์นี้ PO ที่ปิดแล้วจะตัดสต๊อกซ้ำเมื่อย้อนกลับไปจัดส่งแล้ว และการรับคืนเก่าจะค้างยืนยันไม่ได้                                                                                                     |
| `0066_tech_after_lock`                | **ข้อมูลของช่างกรอกย้อนหลังได้บนใบงานที่ล็อกแล้ว** — `save_ticket_tech()` เป็นทางเขียนเดียว และ `enforce_ticket_lock` / `enforce_ticket_item_lock` ปล่อยเฉพาะช่องของช่าง ยอดขายและค่าคอมยังล็อกเหมือนเดิม (ร้านขอ 23 ก.ย.)                                                                                                                                                                                                                                     | ต่ำ. เปลี่ยนเฉพาะ function/trigger ไม่แตะข้อมูล                                                                                                                                                                                                                   |
| `0067_claim_without_service`          | **เคลมประกันได้โดยไม่ต้องเป็นรอบเซอร์วิส** — `service_visits.kind` แยก รอบเซอร์วิส กับ เคลมอย่างเดียว (ไม่กินสิทธิ์เซอร์วิสของลูกค้า) และ `save_service_visit()` รับทั้งสองแบบ                                                                                                                                                                                                                                                                                 | ต่ำ. แถวเดิมเป็นรอบเซอร์วิสตามค่าตั้งต้น                                                                                                                                                                                                                          |
| `0068_item_revenue_kind`              | **รายได้สาขา / รับแทน Finnix ทีละรายการสินค้า** — `ticket_items.revenue_kind` เติมย้อนหลังจาก `tickets.revenue_kind` ของใบงานนั้น และ `save_ticket_children` เขียนช่องนี้                                                                                                                                                                                                                                                                                      | ต่ำ. **ใน release ต้องสร้าง index ก่อน backfill** — 0061 มี deferred trigger บน `ticket_items` ทำให้ UPDATE แล้ว CREATE INDEX ใน transaction เดียวล้มบนข้อมูลจริง (55006) แก้แล้วใน `623aac6`                                                                     |
| `0069_money_account_owner`            | **แหล่งเงินระบุว่าเป็นเงินของสาขาหรือของ Finnix** — `money_accounts.owner` หน้าใบงานเทียบกับรายการที่ขายว่าเงินส่วนของ Finnix เข้าบัญชีของ Finnix หรือไม่                                                                                                                                                                                                                                                                                                      | ต่ำ. แหล่งเงินเดิมเป็นของสาขาตามค่าตั้งต้น                                                                                                                                                                                                                        |
| `0070_owner_known_from`               | `money_accounts.owner_set_at` — การจับคู่เงิน Finnix ใช้กับใบงานหลังวันที่ตั้งเจ้าของบัญชีเท่านั้น ใบงานเก่าที่เคลียร์ไปแล้วไม่ขึ้นเตือน                                                                                                                                                                                                                                                                                                                       | ต่ำ. เพิ่มคอลัมน์                                                                                                                                                                                                                                                 |
| `0071_insurance_payment`              | **ค่าประกันมีการรับเงินของตัวเอง** — `insurance_policies.paid_amount` / `paid_at` / `paid_method`, `save_insurance_policy()` บันทึกการรับเงิน ไม่เพิ่มยอดให้ใบงาน (ใบงานมักล็อกไปแล้ว)                                                                                                                                                                                                                                                                         | ต่ำ. **กรมธรรม์เก่า 11 ฉบับ (฿48,000) ยังไม่มีการรับเงิน — ให้ฝ่ายบัญชีบันทึก**                                                                                                                                                                                   |
| `0072_finnix_peak_doc`                | เลขที่เอกสาร PEAK หนึ่งเลขต่อใบงาน (`tickets.finnix_doc_no`, `save_ticket_finnix_doc()`) แก้ได้แม้ใบงานล็อกแล้ว                                                                                                                                                                                                                                                                                                                                                | ต่ำ. ถูกแทนที่ด้วย 0073                                                                                                                                                                                                                                           |
| `0073_item_finnix_doc`                | **เลขที่เอกสาร PEAK ทีละรายการสินค้า** — ย้ายเลขจาก `tickets.finnix_doc_no` ลง `ticket_items.finnix_doc_no` ของรายการรับแทน แล้ว**ลบคอลัมน์เดิมทิ้ง**; `save_ticket_item_finnix_docs()`                                                                                                                                                                                                                                                                        | ปานกลาง. โค้ดที่ยังอ่าน `tickets.finnix_doc_no` จะพัง — รายงานรายได้พังจริงหลังขึ้นระบบ 27 ก.ย. (checklist 1.4) ค้นทั้ง repo ก่อนลบคอลัมน์ทุกครั้ง                                                                                                                |
| `0074_daily_report_module`            | **โมดูลรายงานการเงินรายวัน** — สิทธิ์เมนูใหม่ `dailyReport` สำหรับหน้า รายงานการเงินรายวัน (ยอดขายที่เก็บเงินได้ แยกปลีก/ส่งและชนิดสินค้า, เงินรับเข้าและค่าใช้จ่ายแยกแหล่งเงิน, งานค้างชำระ, ยอดคงเหลือ) เปิดให้ แอดมิน และ ผู้บริหาร                                                                                                                                                                                                                         | ต่ำ. เพิ่มสิทธิ์ใหม่อย่างเดียว ไม่แตะข้อมูล ถ้ายังไม่รันไฟล์นี้ แอดมินยังเห็นเมนู แต่ผู้บริหารจะไม่เห็นจนกว่าจะรัน                                                                                                                                                |
| `0075_pin_search_path`                | **ปักหมุด search_path** ให้ `current_user_sees_all_shops` ที่หายไปตั้งแต่ 0008 และตรวจว่าฟังก์ชัน SECURITY DEFINER ทุกตัวใน pos ปักหมุดแล้ว                                                                                                                                                                                                                                                                                                                    | ต่ำ. เปลี่ยนแค่การตั้งค่าของฟังก์ชัน ไม่เปลี่ยนการทำงาน                                                                                                                                                                                                           |
| `0076_ticket_id_in_db`                | **เลขใบงานออกโดยฐานข้อมูล** — trigger + advisory lock ต่อสาขา เหมือนเลข PO (0036) แก้เลขชนเมื่อสาขาเกิน 1,000 ใบ และเลขชนเมื่อบันทึกพร้อมกัน                                                                                                                                                                                                                                                                                                                   | ต่ำ. รูปแบบเลขเดิม เลขที่มีอยู่ไม่เปลี่ยน โค้ดเดิมที่ส่งเลขมาเองยังใช้ได้                                                                                                                                                                                         |

### Storage policies for 0014 and 0018 — depends which path you take

The six policies on `storage.objects` need the table's owner, and which role you
get depends on how the SQL is delivered.

**`supabase db push` creates them. Nothing further to do.** The CLI opens its
migration connection with a privileged login role (the `Initialising login
role...` line in its output), which can act as the owner. Confirmed on the
production project: after the push, all six exist with the right roles and
expressions.

**The SQL Editor path cannot.** `storage.objects` is owned by
`supabase_storage_admin`, and the Dashboard SQL Editor — like any `postgres`
connection — is not a member of it. Measured on the production project
(`ykkfxpjjhwwthgmppvgv`):

| Check                                         | Value                    |
| --------------------------------------------- | ------------------------ |
| `storage.objects` owner                       | `supabase_storage_admin` |
| `postgres` is superuser                       | false                    |
| `postgres` member of `supabase_storage_admin` | false                    |
| `set role supabase_storage_admin`             | `permission denied`      |

So pasting `supabase/release-0012-0018.sql` would stop on those six statements —
and on their `drop policy if exists` guards, which need ownership too. The
`set role supabase_storage_admin` recipe this section used to recommend does not
work here: the grant it depends on is not present. (`supabase_admin` is the
superuser that can, but it is not a role you are given.)

Because a hard failure would roll 0014 back and strand the batch part-applied,
both the migrations and the release script now _attempt_ the six and downgrade a
missing privilege to a warning. If you took the SQL Editor path and saw:

```
WARNING:  SKIPPED a storage.objects policy …
```

then create the nine by hand from Dashboard → Storage → Policies on
`expense-attachments`, `ticket-attachments` and `wholesale-attachments`, which runs
as the storage service
rather than `postgres`. The statements are in
[`supabase/storage-policies.sql`](../supabase/storage-policies.sql) with the role
and USING/WITH CHECK placement for each.

Either way, verify:

```sql
select policyname, cmd from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
 order by policyname;
```

Expect nine. Until they exist the buckets are unreadable: uploads still succeed,
but every receipt, slip and QC photo fails to open — the same "ไม่แสดงไฟล์แนบ"
this release exists to fix. `wholesale-attachments` (0055) is worse than
unreadable: without its insert policy the upload itself fails, and since the PO
cannot become จัดส่งแล้ว without an attachment, **ขายส่งจะส่งของไม่ได้เลย**. Nine rows
is necessary but not sufficient; open a file in the app to prove the expressions
actually pass.

### After the push

```bash
npx supabase gen types typescript --linked > lib/types/database.ts
git diff lib/types/database.ts     # expect: no change
```

The types were hand-edited to match these migrations. A non-empty diff means the
hosted schema and this branch disagree — stop and read it.

## 3. Verify on the deployed app

In this order, as an admin:

1. **Book งาน** — the status chips read from the live `statuses` table. This shop
   uses ออกใบงานแล้ว / ยกเลิกนัด, which had no chips before; they should appear
   with real counts, and the counts should follow the period filter.
2. **Dashboard** — the same numbers as those chips for the same period.
3. **ทะเบียนลูกค้า** — new menu entry; it should list the shop's real customers
   with their vehicles and job history.
4. **บัญชี** — add an expense with a receipt, then re-open it and preview the
   file. This exercises the bucket, the RLS policies and the signed URL together.
5. **A ticket** — open one, check the product picker searches by short name, then
   set a ticket to ส่งมอบแล้ว with full payment and confirm it locks.
6. **A ticket's files** — attach a slip to a payment row and a QC photo, save,
   reopen, and preview both. Same three moving parts as step 4 but against the
   `ticket-attachments` bucket, which has its own policies.
7. **MEMO ในใบงาน** (0082) — พิมพ์ข้อความหนึ่งบรรทัด แล้วเช็กว่าชื่อคนเขียนกับ
   เวลาขึ้นถูก จากนั้นสั่งพิมพ์ใบเสนอราคาและยืนยันว่า**ข้อความไม่อยู่บนกระดาษ**
8. **รายได้ Finnix แบบแบ่งยอด** (0084) — ใส่ยอด Finnix บางส่วนในรายการสินค้า
   หนึ่งบรรทัด แล้วเช็กสามที่ว่าตรงกัน: กล่องสรุปใต้การรับเงิน · ตาราง
   รายได้ Finnix ในโมดูลรายได้ · และยอดขายของสาขาที่ต้องเหลือเฉพาะส่วนที่เหลือ
9. **วันที่ส่งงานก่อนวันรับงาน** (0085) — ลองตั้งให้ผิดแล้วกดบันทึก ต้องถูก
   ปฏิเสธพร้อมคำอธิบาย ไม่ใช่บันทึกผ่าน
10. **หลักฐานใน PO ขายส่ง** (0086) — แนบสลิปในรายการรับเงิน กด บันทึก PO
    **ปิดหน้าแล้วเปิดใหม่** แล้วกดชื่อไฟล์ ต้องเห็นรูป ส่วนหลักฐานการจัดส่งของ
    รอบส่งของ ให้กดชื่อไฟล์ดูเช่นกัน ทั้งสองที่ยิงเข้า bucket
    `wholesale-attachments` ซึ่งมี policy ของตัวเอง — การเปิดหน้าใหม่คือ
    หัวใจของข้อนี้ ของเดิมมันดู "สำเร็จ" ทุกครั้งจนกว่าจะรีเฟรช
11. **ค่าธรรมเนียมการโอน** (0087) — การจัดการเงิน/บัญชี → โอน/ฝากเงิน ใส่
    ค่าธรรมเนียมลงไปด้วย แล้วเช็กสามที่: ยอดบัญชีปลายทางต้องเพิ่มเท่ายอดโอน
    **ลบ**ค่าธรรมเนียม · มีรายการใหม่ในหน้าค่าใช้จ่ายกลุ่ม ค่าธรรมเนียม/ภาษี ·
    และบรรทัดการโอนบอกค่าธรรมเนียมกำกับไว้
12. **เช็คที่รอเรียกเก็บ** — หน้าเดียวกัน ต้องมีหัวข้อ "เช็คและเงินที่รอเรียกเก็บ"
    ถ้าสาขานั้นมีเช็คค้าง และยอดคงเหลือข้างบนต้อง**ไม่**รวมมันเข้าไป
13. **คืนฟิล์มไม่เต็มม้วน** (0088) — เปิด PO ที่ขายฟิล์มม้วนที่ชื่อลงท้ายด้วย
    ขนาด เช่น `… 40% (250)` แล้วดูที่ การคืนสินค้า ช่องจำนวนต้องมี **ตร.ฟ.**
    กำกับอยู่ข้างหลัง ใส่ 300 ลงไป บรรทัดใต้แถวต้องอ่านว่า
    `คืนมา 300 ตร.ฟ. = 1.2 หน่วย` — ถ้ามันยังถามเป็นสัดส่วนของม้วน แปลว่าชื่อ
    สินค้าไม่ได้ลงท้ายด้วยขนาด ให้ไปกรอก **ปริมาณต่อหน่วย** ที่ สต็อกสินค้า →
    แก้ไขสินค้า แทน (กรอกครั้งเดียวต่อสินค้า)

    ระบบอ่านเลขท้ายชื่อเฉพาะหมวด **ฟิล์มกรองแสง** กับ **ฟิล์มกันรอย** เท่านั้น
    สินค้าหมวดอื่นที่ชื่อบังเอิญลงท้ายด้วยเลขในวงเล็บ จะไม่ถูกอ่านเป็นตารางฟุต

14. **พิมพ์รายงานสรุปการขาย** — ขายส่ง → รายงานสรุป → ปุ่ม PDF กระดาษต้องออกมา
    **แนวนอน** และ **มีสี** — สามหัวข้อเป็นกรอบสี น้ำเงิน/เขียว/แดง และมีพื้นสี
    เฉพาะแถวหัวข้อ ถ้าพื้นแถวหัวข้อหายไปแต่กรอบยังอยู่ ให้ติ๊ก
    “Background graphics” ในกล่องพิมพ์ของเบราว์เซอร์ ซึ่งเป็นสวิตช์ของเครื่อง
    ผู้ใช้ ไม่ใช่ของระบบ
15. **วันของรายการที่ซื้อเพิ่มทีหลัง** (0089) — เปิดใบงานที่มีสินค้าหลายรายการ
    ที่ สินค้า/การติดตั้ง แต่ละบล็อกต้องมีบรรทัด “ใช้วันของใบงาน …” อยู่ท้าย
    กด **กำหนดวันของรายการนี้เอง** ใส่วันที่ต่างจากใบงาน แล้วกดบันทึกใบงาน
    **ปิดหน้าแล้วเปิดใหม่** วันที่ต้องยังอยู่ — การเปิดหน้าใหม่คือหัวใจของข้อนี้
    ช่องที่ยังไม่ได้เก็บลงฐานข้อมูลจะดู “สำเร็จ” ทุกครั้งจนกว่าจะรีเฟรช
16. **ใบงานขายแยกเป็นคนละใบ** — จากใบงานในข้อ 15 สั่งพิมพ์ **ใบงานขาย** ต้องได้
    **สองใบคนละหน้า** ไม่ใช่สองหัวข้อในใบเดียว แต่ละใบขึ้นหัวว่า “ใบงานขาย”
    ของตัวเอง เขียน “ใบที่ 1/2” บอกวันรับ/ส่งของใบนั้นในกรอบหัวเอกสาร ลิสต์
    เฉพาะของที่ส่งวันนั้น และมีบรรทัด **ยอดงานในใบนี้** แยกจาก **ยอดสุทธิทั้ง
    ใบงาน** จากนั้นเปิดใบงานที่ส่งรอบเดียว (ซึ่งเป็นเกือบทั้งหมด) แล้วพิมพ์
    ใบงานขายอีกใบ — ใบนั้นต้องได้หน้าเดียวหน้าตาเหมือนก่อนอัปเดตทุกประการ ไม่มี
    คำว่า “ใบนี้” โผล่ที่ไหนเลย
17. **ชี้ดูไฟล์แนบ** — ที่ไหนก็ได้ที่มีชื่อไฟล์แนบ (สลิปใน PO, หลักฐานรอบส่งของ,
    ใบเสร็จในค่าใช้จ่าย, สลิปในใบงาน) **เอาเมาส์ไปชี้ค้างไว้** ประมาณหนึ่งวินาที
    ต้องมีการ์ดเล็กโผล่มาให้เห็นตัวไฟล์เลยโดยไม่ต้องกด กดแล้วยังเปิดเต็มจอได้
    เหมือนเดิม — และครั้งนั้นต้องขึ้น **ทันที** เพราะลิงก์ถูกขอไปตอนชี้แล้ว
    บนมือถือไม่มีการชี้ การแตะจึงเปิดเต็มจอตามเดิม ซึ่งถูกต้อง
18. **งานที่ยกเลิกไม่อยู่บนคิว** — เปลี่ยนสถานะใบงานที่นัดไว้ภายในเจ็ดวันเป็น
    **ยกเลิกนัด** แล้วเปิดแดชบอร์ด ใบนั้นต้องหายจาก **การ์ดนัดหมายเจ็ดวัน**
    (ตัวเลขในวงเล็บลดลงด้วย) และจาก **จุดบนปฏิทิน** ของวันนั้น แต่ยังต้องนับอยู่
    ใน **แถบงานทั้งหมด** และยังอยู่ใน **งานล่าสุด** — ตัวเลขบนแถบกดแล้วเข้า
    Book งาน ถ้ากรองออกตัวเลขกับรายการที่มันเปิดจะไม่ตรงกัน

    ชื่อสถานะนี้ถูกเขียนไว้ตรง ๆ ที่ `CANCELLED_STATUS` ใน
    `components/dashboard/Dashboard.tsx` เพราะตาราง `statuses` มีแต่ชื่อกับสี
    ไม่มีช่องบอกความหมาย **ถ้าเปลี่ยนชื่อสถานะนี้ หรือเพิ่มสถานะอื่นที่แปลว่า
    เลิกแล้ว ต้องกลับมาแก้บรรทัดนั้น** ไม่งั้นงานที่ยกเลิกจะกลับขึ้นคิวเงียบ ๆ

19. **เลขที่เช็คและวันที่หน้าเช็คในรายงานสรุป** — เปิด ขายส่ง → รายงานสรุป
    กับ PO ที่รับเช็คไว้ แถวการชำระเงินต้องเขียน **เช็ค `<เลขที่>` `<ธนาคาร>`**
    ในช่องวิธีการชำระ (ข้อความเดียวกับหัวข้อ “เช็ค/เงินที่แจ้งแล้ว” ด้านบนแบบ
    ตัวต่อตัว) และช่องวันที่ชำระต้องมีสองบรรทัด — วันที่รับเช็คไว้ กับ
    **ลงวันที่ `<วันที่หน้าเช็ค>`** ใต้มัน จากนั้นกด **PDF** กระดาษต้องบอก
    เท่ากันทั้งสองอย่าง ไม่ใช่น้อยกว่าบนจอ และไฟล์ **Excel** ชีต “การชำระเงิน”
    ต้องมีคอลัมน์ เลขที่เช็ค / ธนาคาร / วันที่หน้าเช็ค แยกกันคนละช่อง

    เช็คถูกตรวจจากข้อมูล ไม่ใช่จากธง `ชำระด้วยเช็ค` — แถวที่กรอกเลขเช็คไว้แต่
    ธงไม่ได้ติ๊ก (ซึ่งเป็นไปได้กับข้อมูลก่อน 0064) ก็ยังต้องขึ้นเลขเช็คให้เห็น

20. **งานที่ติดตั้งคนละวัน พูดตรงกันทั้งสามที่** — เปิดใบงานที่มีรายการ
    กรอก “วันของรายการนี้” ไว้คนละวันกับหัวใบงาน แล้วตรวจสามที่:

    - **ใบงานติดตั้ง** ต้องแยกเป็นคนละหน้าตามวันติดตั้ง หน้าของรอบหลังพาดหัว
      ว่า **วันที่รับงาน (งานในใบนี้)** เป็นวันของรายการนั้น ไม่ใช่วันของหัว
      ใบงาน และมีบรรทัดเล็ก **ทั้งใบงาน: รับ … · ส่ง …** อยู่ใต้มัน
    - **แดชบอร์ด** วันนั้นต้องมีจุด **ติดตั้งเพิ่ม** บนปฏิทิน และมีแถวของมัน
      บนการ์ดนัดหมายเจ็ดวัน พร้อมชื่อสินค้าที่ติดวันนั้น — ไม่ใช่ของทั้งใบงาน
    - **ใบงานขาย** ยังแยกใบตามวันส่งของเหมือนเดิม (ข้อ 16)

    วันของใบงานเองต้องไม่หายไป: แถวการจองของวันแรกยังอยู่ ไม่ถูก “ติดตั้งเพิ่ม”
    มาแทนที่ และใบงานที่ทำรอบเดียว ซึ่งเป็นงานเกือบทั้งหมด ต้องได้กระดาษกับ
    ปฏิทินหน้าตาเดิมทุกประการ

    “ติดตั้งเพิ่ม” ถูกนับแยกจากแถบสถานะ เหมือน แก้งาน/Service/เคลมประกัน/
    รถสไลด์ — ตัวเลขบนแถบสถานะจึงไม่ขยับ รถคันเดียวไม่ถูกนับเป็นสองงาน

    ปฏิทินวางการมารอบหลังไว้ที่ **วันที่รับงาน** ของรายการ ด้วยกฎเดียวกับหัว
    ใบงาน (ยกเว้นสถานะรอส่งมอบ ที่ใช้วันส่ง) รายการที่กรอกแต่วันส่งไว้ จึงไม่
    งอกนัดใหม่ขึ้นมา — รถยังเข้ามาวันเดิม

21. **ตัวกรองประวัติสต็อก** — เปิด สต็อกสินค้า → ประวัติสต็อก ต้องมีตัวกรอง
    **สาขา / สินค้า / ชนิดสินค้า / ประเภทการเคลื่อนไหว** (เลือกได้ทีละหลายค่า)
    และช่วงเวลา **ตั้งแต่ … ถึง …**

    ข้อสำคัญที่ต้องลอง: เลือกช่วงเวลาที่เก่ากว่า 300 รายการล่าสุด แล้วต้องเจอ
    รายการของช่วงนั้นจริง — การกรองทำที่ฐานข้อมูล ไม่ใช่บนแถวที่หน้าจอถืออยู่
    บรรทัดใต้ตัวกรองบอกเองว่ากำลังอ่านจากไหน (“ค้นจากทั้งสมุด” เทียบกับ “แสดง
    300 รายการล่าสุด”)

    ค่าที่เลือกอยู่ใน URL — ก๊อบลิงก์ส่งให้คนอื่นแล้วต้องเปิดมาเห็นตารางเดียวกัน
    และเปิดมาที่แท็บประวัติสต็อกเลย ไม่ใช่หน้ารายการสต็อก

    คอลัมน์ **สาขา** ขึ้นเฉพาะตอนที่แถวมาจากหลายสาขาปนกัน

22. **เลือกสินค้าด้วยการพิมพ์** — ใน สต็อกสินค้า ทั้งสามแผงที่ต้องเลือก
    สินค้า (**เพิ่มสินค้า → ใช้สินค้าที่มีอยู่แล้ว**, **ปรับสต็อก**, **เบิกใช้
    ภายใน**) ต้องเป็นช่องพิมพ์ค้นหา ไม่ใช่ดรอปดาวน์ยาว ๆ

    พิมพ์ชื่อสินค้าได้ และพิมพ์ชื่อสาขาก็ได้ — สินค้าชื่อเดียวกันมีอยู่ทุกสาขา
    ชื่อสาขาจึงขึ้นอยู่ทางขวาของแต่ละบรรทัด ให้เห็นว่ากำลังจะแก้ของสาขาไหน
    พิมพ์แล้วไม่เจอ ต้องขึ้นว่า “ไม่พบรายการที่ค้นหา” ไม่ใช่กล่องเปล่า

23. **"มีอะไรใหม่" (0100)** — ต้องรัน `release-0100.sql` ก่อน ไม่งั้นจุดสีกับ
    แถบจะไม่ขึ้นเลย (หน้าจอจะเงียบ ไม่ error)

    เข้าระบบด้วยบัญชีที่ยังไม่เคยอ่าน — ใต้หัวข้อต้องมีแถบ **"ระบบอัปเดตแล้ว ·
    มี N เรื่องที่เกี่ยวกับงานของคุณ"** และเมนูชื่อผู้ใช้มุมขวาบนต้องมีจุดสี

    - กด **ไว้ก่อน** → แถบหายจากทุกหน้า แต่ **จุดสียังอยู่** และเมนูยังขึ้น
      "มีอะไรใหม่ N" — นี่คือจุดที่ต้องดูให้ชัด ถ้าจุดสีหายไปด้วย แปลว่าการกด
      ตอนยุ่งกลายเป็นการทิ้งข่าวทั้งหมด ซึ่งผิด
    - กด **ดูว่าอะไรเปลี่ยน** → ไปหน้า มีอะไรใหม่ พอเปิดแล้วทั้งแถบและจุดสีหาย
      โดยไม่ต้องกดปุ่มยืนยันอะไร
    - เข้าหน้านั้นซ้ำจากเมนูชื่อผู้ใช้ รายการต้องยังอยู่ครบ ไม่ใช่หายไปเพราะ
      อ่านแล้ว

    **ตรวจเรื่องสิทธิ์** ด้วยบัญชีที่เข้าได้ไม่ครบทุกเมนู — คนที่เข้าขายส่งไม่ได้
    ต้องไม่เห็นเรื่องเลขที่เช็คในรายงานขายส่ง และตัวเลขบนแถบต้องนับเฉพาะเรื่อง
    ของคนนั้น (ในฐานข้อมูลทดสอบทุกบทบาทเข้าได้ทุกเมนู ข้อนี้จึงตรวจได้เฉพาะบน
    ระบบจริงที่มีการแบ่งสิทธิ์จริง)

    เครื่องหน้าร้านที่ใช้ร่วมกัน: คนที่สองที่ล็อกอินเข้ามาต้องเห็นแถบของตัวเอง
    แม้คนแรกจะกดปิดไปแล้ว — สถานะเก็บรายคนในฐานข้อมูล ไม่ใช่ในเบราว์เซอร์

24. **รับของทั้งใบส่งของในครั้งเดียว** — เปิด สต็อกสินค้า → เพิ่มสินค้า

    กรอก **ผู้ขาย** กับ **เลขที่ใบส่งของ** ครั้งเดียวที่หัวฟอร์ม แล้วกด
    **เพิ่มสินค้าอีกรายการ** ให้ครบตามใบจริง — ผสมของเดิมกับของที่เพิ่งขึ้น
    ทะเบียนใหม่ในใบเดียวกันได้ ปุ่มบันทึกบอกเองว่ากำลังจะบันทึกกี่รายการ

    หลังบันทึก ไปดูที่ **ประวัติสต็อก** ทุกบรรทัดของใบนั้นต้องขึ้น **เลขที่
    ใบส่งของเดียวกัน** — นี่คือข้อที่ต้องดูให้ชัด เพราะเป็นเหตุผลทั้งหมดของ
    การเปลี่ยนนี้ ของเดิมต้องกรอกทีละตัว พิมพ์เลขใบผิดรอบเดียว ล็อตนั้นก็หลุด
    จากใบของมันไปเงียบ ๆ แล้วไล่ย้อนไม่เจอ

    **ผู้ขาย** เป็นช่องพิมพ์ที่มีรายชื่อเก่าห้อยอยู่ — เลือกซ้ำได้ และพิมพ์ชื่อ
    ผู้ขายรายใหม่ก็ยังได้ ไม่ต้องไปขึ้นทะเบียนผู้ขายที่ไหนก่อน

    ถ้าบันทึกไม่ผ่านกลางคัน ข้อความจะบอกว่าเข้าไปแล้วกี่รายการและติดที่รายการ
    ที่เท่าไหร่ **ฟอร์มจะไม่ปิด** — ให้ลบรายการที่เข้าไปแล้วออกก่อนกดซ้ำ ไม่งั้น
    ของสองรายการแรกจะเข้าซ้ำ (การรับของแต่ละบรรทัดเป็นคนละคำสั่ง ย้อนกลับ
    อัตโนมัติไม่ได้)

25. **ชนิดสินค้าใน Book งาน = ชนิดที่มีของจริง** — เปิดใบงานใหม่ แล้วกางช่อง
    **ชนิดสินค้า** รายการต้องตรงกับตัวกรองชนิดสินค้าในหน้า **สต็อกสินค้า**
    ทุกตัว ไม่มีชนิดที่เลือกแล้วช่องสินค้าข้างล่างว่างเปล่า

    ก่อนหน้านี้ช่องนี้อ่านจากรายการตัวเลือกที่ร้านตั้งไว้ ส่วนช่องสินค้าอ่านจาก
    สต็อก สองอย่างนี้จึงไม่ตรงกัน — ในระบบจริงมีสามชนิด (สปอยเลอร์ / ประกัน /
    หน้ากาก) ที่ไม่มีสินค้าสักตัว เลือกแล้วไปต่อไม่ได้และไม่มีอะไรบอกว่าทำไม

    **ใบงานเก่าต้องไม่เปลี่ยน** — เปิดใบที่เคยลงชนิดที่ตอนนี้ไม่มีของแล้ว ช่อง
    ต้องยังโชว์ชนิดเดิมของมัน ไม่ใช่เด้งไปเป็นชนิดแรกในรายการ (บรรทัดอื่นในใบ
    เดียวกันจะไม่เห็นชนิดนั้นให้เลือก ซึ่งถูกแล้ว)

    ชนิดที่มีของแต่ไม่อยู่ในรายการตัวเลือก (เช่น “จอ” ที่มาจากนำเข้าหลาย SKU)
    ตอนนี้เลือกได้แล้ว ต่อท้ายรายการ — เดิมของพวกนี้ขายไม่ได้เลยเพราะเลือกชนิด
    ของมันไม่ได้

26. **รายงานสต็อก (0091)** — ต้องรัน `release-0091.sql` ก่อน

    เปิด สต็อกสินค้า → ประวัติสต็อก → เลือก **ตั้งแต่** และ **ถึง** แล้วรายงาน
    **สรุปสต็อก** จะขึ้นเหนือตารางประวัติ พร้อมปุ่ม **Excel** และ **PDF**
    (ไม่เลือกช่วงเวลา = ไม่มีรายงาน เพราะ “ยกมา” ไม่มีความหมายถ้าไม่มีวันเริ่ม)

    ตรวจว่า **ยกมา + รับเข้า − ใช้ไป = คงเหลือ** ของทุกแถว ถ้าไม่ลงตัวแปลว่า
    มีการเคลื่อนไหวที่ไม่ได้ถูกนับ ให้แจ้งก่อนใช้รายงานตัดสินใจสั่งของ

    - คอลัมน์ **คงเหลือ** เป็นตัวหนา และแถวที่ต้องสั่งเพิ่มเป็นแถบสีทั้งแถว
      พร้อมคำว่า **ให้เบิก**
    - เตือน “ให้เบิก” **เฉพาะฟิล์มกรองแสง** ที่เหลือต่ำกว่า **100 ตร.ฟ.**
      (ร้านกำหนด 30 พ.ย. 2569 — อย่างอื่นไม่ต้องสต๊อกเยอะ) ถ้าเห็นลำโพง
      กล้อง หรือแม้แต่ฟิล์มกันรอยติดธง แปลว่ากฎนี้หลุด
    - คอลัมน์ **คัน** มีสองช่อง กำกับใช้ปกติช่องหนึ่งและงานแก้ไข/ของเสียอีก
      ช่องหนึ่ง นับจากใบงานที่ไม่ซ้ำกัน — รถที่ทั้งติดของใหม่และต้องแก้ นับ
      ทั้งสองฝั่ง **สองช่องนี้บวกกันไม่ได้** และแถวรวมของหมวดนับคันที่ไม่ซ้ำ
      ข้ามสินค้า ไม่ใช่ผลบวกของทุกแถว
    - ฟิล์มม้วนแสดงสองหน่วย: ตัวเลขใหญ่เป็น **ตร.ฟ.** บรรทัดเล็กใต้มันเป็น
      **ม้วน** — ถ้าสองอันสลับกัน ตัวเลขสั่งของจะผิดร้อยเท่า
    - **ยอดรวมด้านบนนับเฉพาะฟิล์ม** ของที่นับเป็นชิ้นไม่ถูกเอามาบวก

27. **ของที่ใช้ไปกับงานแก้ (0091)** — เปิดใบงานที่ติ๊ก **แก้งาน** ไว้ → แท็บช่าง
    ข้างช่อง “จำนวนที่ใช้จริง” จะมีช่องที่สองชื่อ **งานแก้** (ขอบสีเหลือง)
    ใบงานที่ไม่ได้ติ๊กแก้งาน ต้องไม่มีช่องนี้

    กรอกแล้วบันทึก ตัวเลขต้องไปโผล่ที่คอลัมน์ **งานแก้ไข** ในรายงานข้อ 26 และ
    **ใช้ปกติ** ต้องลดลงเท่ากัน — เป็น “ส่วนหนึ่งของ” ไม่ใช่ “เพิ่มจาก”
    **สต็อกต้องไม่ถูกตัดซ้ำ** ยอดคงเหลือต้องไม่ขยับจากการกรอกช่องนี้

    กรอกเกินกว่าที่ตัดจริง ระบบจะตัดลงมาเท่าที่ตัดจริง ไม่ปล่อยให้ใช้ปกติติดลบ

    ของเก่าที่ปิดงานไปแล้วไม่มีตัวเลขนี้ คอลัมน์งานแก้ไขของเดือนก่อน ๆ จึงเป็น
    ศูนย์ทั้งหมด ซึ่งถูกแล้ว — ไม่ใช่ข้อมูลหาย

    _(อยากลองดูหน้าตารายงานก่อนมีข้อมูลจริง: รัน `supabase/demo-stock-report.sql`
    แล้วดูเดือน พ.ย. 2569 — ลบทิ้งด้วย `supabase/demo-stock-report-undo.sql`
    ห้ามรันบนฐานข้อมูลจริงถ้าไม่ได้ตั้งใจ)_

28. **ค่าคอมเซลล์ขายส่ง (0092)** — ต้องรัน `release-0092.sql` ก่อน

    เปิด **ค่าคอมมิชชั่น** → เลื่อนลงล่างสุด จะมีการ์ด **ค่าคอมเซลล์ขายส่ง**
    กับการ์ด **กติกาค่าคอม**

    **ตั้งกติกาก่อนเป็นอย่างแรก** — ถ้ายังไม่มีกติกา ค่าคอมทุกรายการจะเป็น 0
    และการ์ดจะขึ้นเตือนเป็นตัวแดง กติกาคือ "เปอร์เซ็นต์ของเงินที่เก็บได้ โดย
    เปอร์เซ็นต์ขึ้นกับอายุเช็ค" — อยากได้ 2% เท่ากันหมดก็ตั้งขั้นเดียว

    ตรวจว่า:

    - **เช็คที่ยังไม่เคลียร์ริ่ง นับเป็นค่าคอมของเดือนที่รับเช็คมา** ไม่ใช่เดือน
      ที่เงินเข้าบัญชี — ข้อนี้คือหัวใจของทั้งเรื่อง ถ้ารอเคลียร์ ค่าคอมเดือนนี้
      จะไปโผล่อีกสองเดือนข้างหน้า
    - กด **ดูที่มา** ของเซลล์แต่ละคน ต้องเห็นว่าแต่ละบาทมาจาก PO ไหน เช็คกี่วัน
      และกี่เปอร์เซ็นต์ — ค่าคอมที่เถียงกันไม่ได้ คือค่าคอมที่ไม่มีใครเชื่อ
    - **เงินสดและเงินโอนนับเป็นอายุ 0 วัน** จึงได้ขั้นแรกซึ่งเป็น % สูงสุด
    - PO ที่ไม่ได้ระบุชื่อเซลล์ จะขึ้นเป็นคำเตือนสีส้มว่ามีเงินเท่าไหร่ที่ยังไม่
      ถูกคิดให้ใคร — **ไม่ถูกเฉลี่ยหรือยัดให้ใคร** ให้ไปเติมชื่อเซลล์ใน PO

    **เปลี่ยนกติกาทีหลัง** ให้ตั้งอันใหม่โดยใส่ "มีผลตั้งแต่" เป็นวันที่เริ่มใช้
    จริง — เดือนที่จ่ายไปแล้วจะไม่เปลี่ยนตัวเลข เพราะการคำนวณเลือกกติกาตาม
    วันที่เก็บเงินของแต่ละรายการ ไม่ใช่กติกาล่าสุดเสมอ

    **เช็คเด้ง** ตั้งได้สองแบบในกติกา: หักค่าคอมคืนในเดือนที่เด้ง (ค่าตั้งต้น)
    หรือไม่หักเลย — ร้านยังไม่ตัดสิน (1 ธ.ค. 2569) ยอดที่หักใช้อัตรา ณ วันที่รับ
    เช็ค ไม่ใช่อัตราของเดือนที่เด้ง เพื่อให้หักเท่ากับที่เคยจ่ายไปพอดี

    _ยังไม่มีการบันทึก/ล็อกยอดจ่ายรายเดือน_ — ตารางนี้คำนวณสดจากข้อมูลจริง
    ทุกครั้งที่เปิด ถ้าแก้ PO ย้อนหลัง ตัวเลขเดือนเก่าจะขยับตาม ถ้าต้องการให้
    ปิดยอดแล้วล็อกไว้ ต้องทำเพิ่ม

29. **เหตุผลการเบิก และใบงานที่เกี่ยวข้อง (0093)** — ต้องรัน `release-0093.sql` ก่อน

    เปิด **สต็อกสินค้า** → **เบิกใช้ภายใน** ฟอร์มจะมีช่อง **เหตุผล** (เหมือนเดิม)
    และช่องใหม่ **เลขที่ใบงาน (ถ้าเบิกไปใช้กับงานลูกค้า)** ซึ่งพิมพ์ค้นหาได้

    ตรวจว่า:

    - ลองเบิกหนึ่งรายการ ใส่เหตุผล **แล้วไม่ผูกใบงาน** → ในประวัติต้องเห็น
      เหตุผลเป็นบรรทัดของตัวเอง ใต้ชื่อคนเบิก — **ก่อน 0093 ช่องนี้กรอกแล้วหาย**
      ทุกครั้ง ร้านจึงต้องเดินไปถามคนเบิก
    - ลองเบิกอีกรายการ **ผูกกับใบงานจริง** → ในประวัติต้องมีเลขใบงานเป็นลิงก์
      กดแล้วไปที่ใบงานนั้น และในใบงานต้องมีการ์ด **เบิกใช้ภายในสำหรับใบงานนี้**
      ขึ้นเหนือช่องบันทึกช่วยจำ
    - การ์ดในใบงาน **อ่านอย่างเดียว** การเบิกทำที่หน้าสต็อกเหมือนเดิม

    **ของเก่าที่เบิกไปแล้วจะไม่มีเหตุผล** — คอลัมน์นี้เพิ่งมี ค่าตั้งต้นเป็นค่าว่าง
    และระบบไม่เดาให้ รายการเก่าจะแสดงเหมือนเดิมทุกประการ

    **เลขใบงานที่ไม่มีอยู่จริง ไม่ทำให้การเบิกล้มเหลว** — ระบบจะบันทึกการเบิกไว้
    โดยไม่ผูกใบงาน เพราะของออกจากชั้นไปแล้วตอนกดบันทึก การปฏิเสธเพราะพิมพ์เลขผิด
    จะทำให้สต็อกในระบบไม่ตรงกับของจริงทันที

    **ลบใบงานทิ้ง ใบเบิกยังอยู่** (`on delete set null`) ไม่ใช่ลบตาม — ใบงานหาย
    ไม่ได้แปลว่าของที่เบิกไปแล้วกลับขึ้นชั้น

30. **ประกาศจากร้าน (0094)** — ต้องรัน `release-0094.sql` ก่อน

    เปิดเมนูชื่อคุณมุมขวาบน → **มีอะไรใหม่** จะมีบล็อก **ประกาศจากร้าน** อยู่
    บนสุด เหนือข่าวการเปลี่ยนแปลง

    **เฉพาะแอดมินที่เห็นปุ่ม "เพิ่มประกาศ"** (ร้านตอบ 1 ธ.ค. 2569) — ไม่ใช่
    สิทธิ์ที่เปิดให้บทบาทอื่นได้ในหน้าจัดการสิทธิ์ เพราะประกาศขึ้นหน้าจอของ
    ทุกคนในร้าน การให้สิทธิ์นี้คือการให้สิทธิ์พูดแทนร้าน

    ตรวจว่า:

    - ประกาศธรรมดา → ไปรวมในแถบบาง ๆ ด้านบนทุกหน้า ซึ่งตอนนี้พูดว่า
      "มีประกาศจากร้าน N เรื่อง" แทนที่จะพูดว่าระบบอัปเดต
    - **ติ๊ก "ด่วน"** → ขึ้นเป็น **แถบแดงบนทุกหน้า** ไม่มีปุ่ม "ไว้ก่อน" มีแต่
      "รับทราบ" และไม่หายจนกว่าแต่ละคนจะกด (ร้านตอบว่าด่วนควรเด่นกว่าแถบปกติ)
    - **ใส่วันหมดอายุ** แล้วประกาศหายไปเองหลังวันนั้น — นับรวมวันนั้นด้วย
      ประกาศ "ถึง 3 ธ.ค." ยังอยู่ตลอดวันที่ 3
    - เลือก **ใครเห็น** เป็นสาขาเดียวได้ ลองล็อกอินเป็นคนของอีกสาขาแล้วต้อง
      ไม่เห็น — ด่านจริงคือ RLS ที่ฐานข้อมูล ไม่ใช่การซ่อนบนหน้าจอ

    **ประกาศที่หมดอายุแล้ว แอดมินยังเห็นได้** ใต้หัวข้อ "ประกาศที่ไม่ได้แสดงอยู่"
    เพื่อแก้วันหรือลบทิ้ง — ใบที่มองไม่เห็นคือใบที่แก้ไม่ได้ **ปุ่มลบคือลบจริง**
    ไม่ใช่ถังขยะ

    _ยังไม่มีการเจาะจงรายบทบาท_ (เอกสารออกแบบเสนอไว้ แต่ร้านยังไม่ได้ขอ) —
    ตอนนี้เลือกได้แค่ ทุกสาขา หรือ เฉพาะสาขา เพิ่มทีหลังได้โดยไม่ต้องย้ายข้อมูล

31. **จำนวนครั้ง Service ผูกกับสินค้า (0095)** — ต้องรัน `release-0095.sql` ก่อน

    เปิด **สต็อกสินค้า** → กดแก้ไขสินค้า จะมีช่องใหม่ **จำนวนครั้ง Service ที่
    ให้ฟรี** อยู่ถัดจาก หน่วยย่อย

    ช่องนี้เคยมีอยู่ในแผงรับของของต้นแบบ และมีคอลัมน์ในไฟล์ Excel นำเข้าหลาย SKU
    มาตลอด แต่ตาราง `stock` ไม่มีที่เก็บ — ตัวเลขที่กรอกจึงหายทุกครั้ง เรื่อง
    เดียวกับช่อง "เหตุผล" ของใบเบิกใน 0093

    ตรวจว่า:

    - ตั้งจำนวนครั้งให้สินค้ากันรอยสักตัว แล้วเปิดใบงานใหม่ที่ขายตัวนั้น →
      ช่อง **จำนวนครั้ง** ในบล็อก Service ต้องเติมมาให้เอง และยัง**แก้รายคันได้**
    - เปิด **ใบงานเก่าที่เคยกรอกจำนวนไว้แล้ว** → ตัวเลขต้องเป็นของเดิม ไม่ถูก
      เปลี่ยนตามสินค้า นี่คือข้อที่ร้านสั่งไว้ว่า **"ไม่ยุ่งใบงานเก่า"**
      (1 ธ.ค. 2569) — สิ่งที่ตกลงกับลูกค้าคันนั้นไว้ ไม่ควรขยับเพราะมีคนไปแก้
      ค่าตั้งต้นของสินค้าทีหลัง
    - เปิด **ใบงานเก่าที่เว้นช่องนี้ว่างไว้** → จะเห็นจำนวนจากสินค้าขึ้นมาให้
      นี่คือส่วนที่ "มีผลกับงานย้อนหลัง" และมันเกิดตอนแสดงผล **ไม่มีการเขียนทับ
      ข้อมูลเก่าแม้แต่ใบเดียว**
    - นำเข้า Excel หลาย SKU โดยกรอกคอลัมน์ _จำนวนครั้ง Service (เฉพาะฟิล์มกันรอย)_
      → ตัวเลขต้องติดไปกับสินค้าจริง ๆ แล้ว

    **ของเดิมเป็น 0 ทุกตัว** เพราะไม่เคยมีค่าให้ย้ายมา ต้องไปไล่ตั้งเองทีละตัว
    เฉพาะตัวที่ขายพ่วงบริการ — 0 แปลว่า "ไม่ได้ให้ฟรี" ซึ่งถูกสำหรับสินค้าส่วนใหญ่

32. **หมวดค่าใช้จ่าย 4 หมวดใหญ่ (0096)** — ต้องรัน `release-0096.sql` ก่อน

    เปิด **ค่าใช้จ่าย** → เพิ่มรายการ → ช่อง **หมวด** จะมีให้เลือก 22 หมวด
    เรียงตามลำดับในรายงานการเงินรายเดือนของร้าน (ต้นทุนขาย → บุคลากร →
    ดำเนินงาน/สาธารณูปโภค → บริหาร) ไม่ได้เรียงตามตัวอักษร เพราะคนที่คีย์
    ค่าใช้จ่ายกับคนที่อ่านรายงาน เป็นคนเดียวกัน

    ตรวจว่า:

    - **ห้าหมวดเดิมยังอยู่ชื่อเดิมครบ** (ค่าเช่า / ค่าน้ำ-ไฟ / เงินเดือน /
      ค่าวัสดุสิ้นเปลือง / การตลาด) — ค่าใช้จ่ายที่คีย์ไว้แล้วอ้างชื่อพวกนี้อยู่
      ถ้าเปลี่ยนชื่อ ของเก่าจะหลุดหมวดทันที
    - รายการค่าใช้จ่ายเก่า **เปิดดูแล้วหมวดยังเป็นอันเดิม** ไม่มีอะไรถูกย้าย

    **`ค่าน้ำ-ไฟ` ยังอยู่ ทั้งที่รายงานแยกเป็นค่าไฟฟ้ากับค่าน้ำประปา** —
    แยกย้อนหลังให้ไม่ได้ เพราะไม่มีใครรู้ว่าบิลไหนเป็นน้ำเป็นไฟ มันจะอยู่เป็น
    บรรทัดของตัวเองในหมวดเดียวกัน และหายไปเองเมื่อไม่มีคนเลือกแล้ว

    **หมวดที่ร้านเพิ่มเองทีหลัง** จะยังไม่มีหมวดใหญ่ และจะไปรวมอยู่ท้ายรายงาน
    ในกลุ่ม "อื่น ๆ" ให้เห็น ไม่ใช่หายไปเงียบ ๆ

33. **แก้หมวดค่าใช้จ่ายให้ตรงหลักบัญชี (0097)** — ต้องรัน `release-0097.sql` ก่อน

    สามอย่างที่ 0096 ใส่ผิด และแก้แล้วในไฟล์นี้

    - **ถอด "ค่าภาษี (ณ ที่จ่าย)" ออกจากรายการหมวดค่าใช้จ่าย** — ไม่ใช่
      ค่าใช้จ่าย เป็นสินทรัพย์ (ถูกหักไว้ รอขอคืน) หรือหนี้สิน (หักเขาไว้
      รอนำส่ง) รายงานของร้านเองวางไว้ถูกแล้วใต้ เจ้าหนี้ (ค้างจ่าย)
      _ถอดเฉพาะเมื่อยังไม่มีใครคีย์_ — ถ้ามีแล้วจะไม่ถอด ให้มาคุยกันก่อน
    - **หมวดใหญ่ "ต้นทุนขาย" เปลี่ยนชื่อเป็น "ซื้อสินค้าเข้าสต็อก (ไม่ใช่
      ค่าใช้จ่าย)"** และรายงานจะไม่นับกลุ่มนี้ในยอดค่าใช้จ่าย — ของที่ซื้อเข้ามา
      เป็นสินค้าคงเหลือ จนกว่าจะขายออกไป ถ้านับเป็นค่าใช้จ่ายด้วย เงินก้อนเดียว
      จะถูกนับสองครั้ง เพราะต้นทุนของที่ขายไปมาจากล็อตอยู่แล้ว (0027)
    - **"สมทบประกันสังคม" → "สมทบประกันสังคม (ส่วนนายจ้าง)"** ส่วนที่หักจาก
      เงินเดือนลูกจ้างเป็นเงินของลูกจ้างที่ร้านถือไว้แทน ไม่ใช่ต้นทุนของร้าน
      ถ้าคีย์ยอดนำส่งทั้งก้อน ค่าใช้จ่ายจะเกินจริงทุกเดือน

    ตรวจหลังรัน: เปิด **ค่าใช้จ่าย** → หมวดต้องไม่มี "ค่าภาษี (ณ ที่จ่าย)" แล้ว
    และต้องเห็น "สมทบประกันสังคม (ส่วนนายจ้าง)"

    _ยังไม่ได้แก้ในชุดนี้_: ค่าแรงช่างยังปนอยู่กับเงินเดือนออฟฟิศ (ตามหลักควรอยู่
    ในต้นทุนบริการ) และยังไม่มีค่าเสื่อมราคา/ดอกเบี้ยจ่าย — สองเรื่องนี้เปลี่ยน
    โครงรายงาน รอร้านตัดสิน

34. **หมวดค่าใช้จ่าย = โครงงบกำไรขาดทุน (0098)** — ต้องรัน `release-0098.sql` ก่อน

    ร้านตอบครบทุกข้อ 1 ธ.ค. 2569 หมวดค่าใช้จ่ายถูกจัดใหม่เป็น 4 กลุ่มที่**เป็น**
    โครงงบกำไรขาดทุน เพื่อให้รายงานกระทบกับงบของสำนักงานบัญชีได้ทีละบรรทัด

    ```
    รายได้สุทธิ
     − ต้นทุนขายและบริการ    = กำไรขั้นต้น
     − ค่าใช้จ่ายในการขาย
     − ค่าใช้จ่ายในการบริหาร  = กำไรจากการดำเนินงาน
     − ต้นทุนทางการเงิน       = กำไรก่อนภาษี
    ```

    เปิด **ค่าใช้จ่าย** → เพิ่มรายการ → ช่องหมวดจะมี **หมวดใหญ่กำกับอยู่ทางขวา**
    ของทุกตัวเลือก และ**พิมพ์ชื่อหมวดใหญ่เพื่อค้นได้** (พิมพ์ "บริหาร" แล้วเหลือ
    เฉพาะค่าใช้จ่ายบริหาร)

    ตรวจว่า:

    - กลุ่ม **ซื้อสินค้าเข้าสต็อก (ไม่ใช่ค่าใช้จ่าย)** ยังอยู่ และรายงานจะไม่นับ
      กลุ่มนี้ในยอดค่าใช้จ่าย (0097)
    - **ค่าใช้จ่ายเก่าทุกรายการยังอยู่หมวดเดิม** ไม่มีอะไรถูกย้าย มีแต่หมวดถูก
      จัดกลุ่มใหม่

    ━━ งานที่ร้านต้องทำเอง ━━

    **แยกเงินเดือนช่าง ออกจากเงินเดือนออฟฟิศ** (ร้านแจ้งว่าจะแยกย้อนหลังให้เอง)
    หมวด `เงินเดือน` เดิมเป็นก้อนรวม ระบบแยกให้ไม่ได้เพราะไม่มีใครรู้ว่าก้อนไหน
    เป็นของใคร ของเก่าจึงไม่ถูกแตะแม้แต่บาทเดียว ให้ไปคีย์ใหม่เป็น
    `ค่าแรงช่าง` (ต้นทุนขายและบริการ) กับ `เงินเดือนพนักงานออฟฟิศ` (บริหาร)

    **ระหว่างที่ยังไม่แยก กำไรขั้นต้นจะสูงเกินจริง** เท่ากับค่าแรงช่างที่ยังปนอยู่
    ในหมวดบริหาร รายงานจะขึ้นบรรทัดเตือนพร้อมจำนวนเงิน ไม่ใช่ปล่อยให้เข้าใจผิด
    เงียบ ๆ พอแยกครบแล้ว หมวด `เงินเดือน` จะไม่เหลือรายการ และลบทิ้งได้

    **ค่าเสื่อมราคา** มีหมวดให้แล้ว แต่ระบบไม่มีทะเบียนทรัพย์สิน ร้านแจ้งว่าจะ
    คีย์เองเป็นยอดรวมต่อเดือน (1 ธ.ค. 2569) — ถ้าไม่คีย์ กำไรจะสูงเกินจริงและ
    จะไม่ตรงกับงบของสำนักงานบัญชี

    **ไม่ปันส่วนค่าเช่า/ค่าไฟ** ตามที่ร้านเลือก ค่าเช่าและค่าสาธารณูปโภคอยู่ใน
    ค่าใช้จ่ายบริหารทั้งก้อน ไม่ปันเข้าต้นทุนบริการ ผลคือกำไรขั้นต้นสูงกว่าความ
    จริงเล็กน้อย และค่าใช้จ่ายบริหารสูงกว่าความจริงเท่ากัน รายงานเขียนกำกับไว้

    **เส้นแบ่งระหว่าง `ค่าวัสดุสิ้นเปลือง` กับ `วัสดุ/อุปกรณ์สำนักงาน`** (ร้าน
    ตกลง 1 ธ.ค. 2569): **ของสิ้นเปลือง = ใช้แล้วหมด · อุปกรณ์สำนักงาน = ใช้ซ้ำได้**
    สองหมวดนี้ชื่อใกล้กันมาก ถ้าไม่มีกติกา คนคีย์จะเลือกสลับกันไปมาแล้วเทียบเดือน
    ไม่ได้ — ต้องบอกกติกานี้กับทุกคนที่คีย์ค่าใช้จ่าย

35. **ค่าเสียหายรถลูกค้า · เบ็ดเตล็ด · ระบบเดาหมวดให้ (0099)** — ต้องรัน
    `release-0099.sql` ก่อน

    ━━ หมวดใหม่ 3 หมวด ━━

    ร้านถาม 1 ธ.ค. 2569 ว่าค่าซ่อมสี/ค่าอะไหล่รถลูกค้าที่เสียหายระหว่างติดตั้ง
    ควรอยู่หมวดไหน คำตอบคือ **ต้นทุนขายและบริการ** ไม่ใช่ค่าใช้จ่ายบริหาร

    - `ค่าซ่อมสี/ตัวถังรถลูกค้า`
    - `ค่าอะไหล่ทดแทนให้ลูกค้า`
    - `ค่าใช้จ่ายเบ็ดเตล็ด` (บริหาร)

    มันเกิดจากการทำงานให้ลูกค้ารายนั้นโดยตรง เหมือนงานแก้และงานเคลม และโตตาม
    ปริมาณงาน **ผลที่ตั้งใจให้เกิดคือมันจะไปกดกำไรขั้นต้น** — ร้านที่ช่างทำรถ
    ลูกค้าเสียหายบ่อย จะเห็นกำไรขั้นต้นต่ำลงจริง ถ้าซ่อนไว้ในค่าใช้จ่ายบริหาร
    กำไรขั้นต้นจะยังสวย แล้วปัญหาคุณภาพงานจะดูเหมือนปัญหาค่าโสหุ้ย ซึ่งแก้คนละทาง

    แยกสองบรรทัดเพราะบอกคนละเรื่อง: รอยขีดข่วนตอนลอกฟิล์ม กับ กระจังหักตอน
    ถอดกันชน ไม่ได้แก้ด้วยวิธีเดียวกัน

    **ถ้าเคลมประกันได้** เงินที่ได้คืนเป็นรายได้อื่น ไม่ใช่เอาไปลบบรรทัดนี้ให้
    เป็นศูนย์ — ตัวเลขความเสียหายที่เกิดขึ้นจริงต้องยังเห็นอยู่

    **ค่าใช้จ่ายเบ็ดเตล็ดควรเล็ก** ถ้าเดือนไหนโตขึ้นมาก แปลว่ามีหมวดที่ควรมีแต่
    ยังไม่มี ไม่ใช่แปลว่าเดือนนั้นจุกจิกเยอะ

    ━━ ระบบเดาหมวดให้ ━━

    ร้านขอ: _"ให้คุณจำหมวดค่าใช้จ่ายจากการบันทึกเข้าระบบ บ่อย ๆ ซ้ำ ๆ กัน หรือ
    ใกล้เคียง ให้แนะนำหมวดขึ้นมาเลยเพื่อให้ไม่เลือกเองแล้วพลาด"_

    พิมพ์รายละเอียดแล้วใต้ช่องหมวดจะขึ้นปุ่ม **"น่าจะเป็น …"** พร้อมบอกว่าเดาจาก
    รายการไหน และเคยคีย์แบบนั้นกี่ครั้ง กดแล้วเลือกให้

    ตรวจว่า:

    - พิมพ์รายละเอียดที่เคยคีย์มาก่อน เช่น _ค่าไฟฟ้า กฟภ. เดือน ต.ค._ → ต้องเสนอ
      หมวดเดียวกับที่เคยลงไว้
    - **เลือกหมวดเองแล้ว ข้อเสนอต้องหายไป** ไม่ใช่ยืนชวนให้กดทับ
    - พิมพ์สั้น ๆ อย่าง _ค่า_ ต้องไม่เสนออะไร
    - เรื่องที่ไม่เคยคีย์มาก่อนเลย ต้องไม่เสนอ ไม่ใช่เดาสุ่ม

    **เป็นข้อเสนอ ไม่ใช่เลือกให้** โดยตั้งใจ ตัวช่วยที่เซ็ตค่าลงช่องเองจะผิด
    เงียบ ๆ ด้วย คนกรอกจะเลิกมองช่องนั้น แล้ววันที่มันเดาผิดจะไม่มีใครจับได้จน
    ถึงตอนปิดงบ

    **มันเรียนจากสิ่งที่ร้านคีย์จริง** ช่วงแรกจึงอาจเสนอหมวดเก่าที่กำลังจะเลิกใช้
    (เช่น `ค่าน้ำ-ไฟ`) พอคีย์หมวดใหม่ไปสองสามครั้ง มันจะเปลี่ยนตาม — ไม่ต้อง
    ไปตั้งค่าอะไร

36. **รับของเข้าสต็อก สร้างค่าใช้จ่ายให้เอง (0101)** — ต้องรัน
    `release-0101.sql` ก่อน

    ร้านขอ 4 ธ.ค. 2569: _"การเพิ่มสต๊อกโดยการซื้อเพิ่มนี้ ให้แสดงยอดรวมของการซื้อ
    แต่ละครั้ง และมีปุ่มสำหรับใส่ข้อมูลการจ่ายเงิน … เพื่อให้เกิดความถูกต้องควรให้
    การสต๊อกเชื่อมไปหาข้อมูลค่าใช้จ่าย รวมถึงเจ้าหนี้ด้วย"_

    เปิด **สต็อกสินค้า → เพิ่มสินค้า** เมื่อ **ที่มา = ซื้อเพิ่ม** จะมีกล่อง
    **การจ่ายเงินของใบส่งของนี้** โผล่ขึ้นมา พร้อม **ยอดรวม** ที่อัปเดตตามที่พิมพ์

    ตรวจว่า:

    - พิมพ์จำนวนกับราคาต่อหน่วย → **ยอดรวมขยับตามทันที** (จำนวน × ราคา ทุกบรรทัด)
    - เลือก **รอจ่าย** + ครบกำหนดวันที่ → บันทึก แล้วไปที่ **ค่าใช้จ่าย** ต้องเจอ
      รายการ _"รับของเข้าสต็อก · <ชนิดสินค้า> · จาก <ผู้ขาย> · ใบส่งของ <เลขที่>"_
      สถานะ **รอจ่าย** และต้องไปโผล่ในเจ้าหนี้ด้วย
    - เลือก **จ่ายแล้ว** + วันที่ + แหล่งเงิน → รายการขึ้นเป็นจ่ายแล้ว พร้อมแหล่งเงิน
    - เปลี่ยน **ที่มา** เป็นของแถมหรือโอนย้ายจากสาขาอื่น → **กล่องนี้ต้องหายไป**
      และต้องไม่สร้างค่าใช้จ่าย เพราะไม่มีเงินออก

    ━━ สิ่งที่ตั้งใจให้เป็นแบบนี้ ━━

    **หนึ่งบรรทัดค่าใช้จ่ายต่อหนึ่งหมวด ไม่ใช่ต่อหนึ่งสินค้า** ใบส่งของที่มีฟิล์ม
    ห้าม้วนไม่ควรกลายเป็นห้าบรรทัดในหน้าค่าใช้จ่าย แต่ก็ไม่ใช่บรรทัดเดียวรวด
    เพราะหมวดคือสิ่งที่งบกำไรขาดทุนใช้แยก

    **ชนิดสินค้าที่ยังไม่มีหมวด "ซื้อ…" ของตัวเอง ตกมาที่หมวดกลาง**
    `ซื้อสินค้าเข้าสต็อก` — ร้านเพิ่มชนิดสินค้าใหม่ได้ตลอด และหมวดค่าใช้จ่ายไม่ได้
    โตตามเอง การบังคับให้ตรงกันเป๊ะ แปลว่าการรับของจะล้มเพราะเรื่องที่คนรับของ
    แก้ไม่ได้

    **ยอดพวกนี้ไม่นับเป็นค่าใช้จ่ายในงบกำไรขาดทุน** มันอยู่ในกลุ่ม _ซื้อสินค้า
    เข้าสต็อก (ไม่ใช่ค่าใช้จ่าย)_ (0097) เพราะของที่ซื้อเข้ามาเป็นสินค้าคงเหลือ
    จนกว่าจะขายออกไป และต้นทุนของที่ขายไปมาจากล็อตที่ใบงานตัดจริง (0027) —
    ถ้านับยอดซื้อเป็นค่าใช้จ่ายด้วย เงินก้อนเดียวจะถูกนับสองครั้ง **แต่ยังนับเป็น
    เจ้าหนี้และเป็นเงินที่จ่ายออกจริง** ซึ่งเป็นสิ่งที่ร้านขอ

    **ค่าตั้งต้นคือ "รอจ่าย" ไม่ใช่ "จ่ายแล้ว"** ของมาถึงก่อนเงินออกเป็นปกติใน
    การค้าแบบมีเครดิต ค่าตั้งต้นที่บอกว่าจ่ายแล้วทั้งที่ยังไม่จ่าย จะทำให้เจ้าหนี้
    หายไปเงียบ ๆ ทุกใบที่คนกดผ่าน

    **ของเข้าแล้วแต่ค่าใช้จ่ายไม่ผ่าน จะขึ้นข้อความเตือน ไม่ใช่ปิดแผงเงียบ ๆ**
    (เช่นคนรับของไม่มีสิทธิ์บันทึกค่าใช้จ่าย) ของอยู่บนชั้นจริงแล้ว การย้อนการรับ
    ของทั้งใบจะทำให้สต็อกไม่ตรงกับของจริง — บอกไปตรง ๆ ว่าต้องไปคีย์ค่าใช้จ่ายเอง

37. **ยอดขายแยกชนิดสินค้า ตัดเป็นรายการจริง** — ไม่ต้องรัน SQL

    ร้านขอ 4 ธ.ค. 2569: _"จำนวนเงินพวกนี้ควรแสดงผลตามยอดจริง ไม่ใช่เฉลี่ยจาก
    การรับเงิน"_

    เดิมเงินที่รับมาหนึ่งก้อนถูกหารเฉลี่ยลงทุกรายการในใบตามสัดส่วนราคา งานมูลค่า
    20,000 ที่มีสเปรย์ 100 บาทอยู่ในใบ จึงรายงานว่าขาย **สเปรย์ 4.18** ในวันที่
    ไม่มีใครขายสเปรย์ ตอนนี้รายการในใบถูกเรียงต่อกันตามลำดับในใบ แล้วเงินแต่ละงวด
    ตัดไล่ไปทีละรายการ

    ตรวจที่ **รายงานการเงิน → รายวัน** และ **แดชบอร์ด** (ทั้งสองหน้าใช้กติกา
    เดียวกัน) ว่า:

    - ใบที่เก็บเงินครบ ทุกชนิดสินค้าขึ้น **ราคาของตัวเองเป๊ะ** ไม่มีเศษสตางค์
    - ใบที่จ่ายมัดจำ ขึ้นเป็นรายการที่ตัดครบแล้วเต็มจำนวน **เหลือค้างได้แค่
      รายการเดียว**
    - งวดถัดไปของใบเดิม **ตัดรายการถัดไป** ไม่ใช่เริ่มนับจากรายการแรกใหม่
      (ถ้าเริ่มใหม่ ฟิล์มใบเดียวจะถูกรายงานว่าขายสองรอบ)
    - ยอดรวมของตาราง ① ยังเท่ากับ **ยอดขายที่เก็บเงินได้** ที่หัวรายงาน

    ━━ สิ่งที่จะโผล่ขึ้นมาใหม่ และเป็นเรื่องที่ต้องตาม ━━

    **บรรทัด `รับเกินยอดในใบ`** โผล่เมื่อเงินที่รับมาของใบนั้นมากกว่ารายการใน
    ใบรวมกัน — เช่น ลูกค้าจ่าย 6,400 แต่รายการในใบรวมได้ 6,000 กติกาเฉลี่ยแบบเดิม
    กลบส่วนเกินนั้นเข้าไปในฟิล์ม จึงไม่เคยมีใครเห็น ถ้าเห็นบรรทัดนี้ **ให้ไปเปิด
    ใบงานนั้นแล้วเติมรายการที่ยังไม่ได้คีย์** ไม่ใช่บั๊ก แต่เป็นงานที่คีย์ไม่ครบ

    (`ไม่ระบุชนิด` ยังหมายถึงอีกเรื่อง — ใบที่ไม่มีรายการที่มีราคาเลย)

    ━━ ลำดับไหนคือ "รายการถัดไป" ━━

    ลำดับที่รายการอยู่ในใบ และลำดับที่เงินเข้า ไม่มีคำตอบที่ถูกกว่านี้ — ลูกค้า
    จ่ายเงินก้อนเดียวให้ทั้งคัน รายงานจึงบอกตามที่ตัดได้จริง แทนที่จะสร้างความ
    ละเอียดที่ข้อมูลไม่มี คิวรีทั้งสองหน้าสั่ง `order by id` ให้ทั้งรายการและ
    การจ่ายเงินแล้ว เพราะ PostgREST ไม่รับประกันลำดับของตารางที่ฝังมา ถ้าไม่สั่ง
    ตัวเลขจะสลับกันเองได้ระหว่างการโหลดสองครั้ง

38. **หมวดสินทรัพย์ถาวร (0102)** — ต้องรัน `release-0102.sql` ก่อน

    ร้านถาม 5 ธ.ค. 2569: _"หากมีค่าใช้จ่ายในการก่อสร้าง/ซ่อมแซมร้าน ที่จะเปิดใหม่
    ควรเป็นหมวดค่าใช้จ่ายอะไร ประเภทไหน"_

    เปิด **ค่าใช้จ่าย → ตั้งหมวดใหญ่** ต้องเห็นกลุ่มใหม่ **สินทรัพย์ถาวร
    (ไม่ใช่ค่าใช้จ่าย)** พร้อมสี่หมวด: `ก่อสร้าง/ตกแต่งร้าน` ·
    `เครื่องมือและอุปกรณ์` · `เครื่องตกแต่งและเครื่องใช้สำนักงาน` · `ยานพาหนะ`

    ตรวจว่า:

    - คีย์ค่าใช้จ่าย `ก่อสร้าง/ตกแต่งร้าน` สักรายการ แล้วเปิด
      **รายงานการเงิน → รายเดือน** ของเดือนนั้น ยอดนั้น **ต้องไม่อยู่ในตาราง
      ค่าใช้จ่ายดำเนินงาน** และ **ไม่กระทบกำไร**
    - แต่ต้องยังโผล่ใน **เจ้าหนี้** (ถ้าคีย์เป็นรอจ่าย) และใน **เงินจ่ายออก**
      ของกระแสเงินสด — ผู้รับเหมาวางบิลเป็นงวด ต้องตามได้
    - บันทึกท้ายตารางค่าใช้จ่ายต้องขึ้นบรรทัดบอกยอดที่จ่ายไปในเดือนนั้น

    ━━ เส้นแบ่งที่คนคีย์ต้องรู้ ━━

    **ทำให้ดีขึ้น / ใหม่ขึ้น / อายุยาวขึ้น → ทุน** (หมวดในกลุ่มนี้) ·
    **รักษาสภาพเดิม → ค่าใช้จ่าย** (`ซ่อมแซมอาคาร/สถานที่` เหมือนเดิม)

    ตกแต่งร้านสาขาใหม่ ฝ้า พื้น ผนัง ระบบไฟ หน้าร้าน ป้ายติดตั้งถาวร = ทุน ·
    ทาสีใหม่ เปลี่ยนหลอดไฟ ซ่อมหลังคารั่ว = ค่าใช้จ่าย

    ค่าเช่าช่วงตกแต่ง เงินเดือนช่วงเทรนพนักงาน โฆษณาเปิดร้าน **เป็นค่าใช้จ่าย
    ของเดือนนั้น** ลงหมวดของตัวมันเอง ไม่ต้องเอาไปรวมเป็นมูลค่าร้าน —
    มาตรฐานบัญชีไม่ให้ตั้งเป็นสินทรัพย์

    ━━ สิ่งที่ยังต้องทำเอง ━━

    **ค่าเสื่อมราคารายเดือนยังคีย์มือ** ที่หมวด `ค่าเสื่อมราคา` (กลุ่มค่าใช้จ่าย
    ในการบริหาร) เหมือนที่ตกลงกันไว้ตอน 0098 — ระบบไม่ได้ตัดให้เอง

    อายุที่ใช้ตัด: **ส่วนปรับปรุงอาคารเช่า ตัดตามอายุสัญญาเช่า หรืออายุใช้งาน
    แล้วแต่อันไหนสั้นกว่า** (เช่าร้าน 3 ปี ก็ตัด 3 ปี เพราะถ้าไม่ต่อสัญญา
    ของตกแต่งนั้นเอากลับไม่ได้) · เครื่องมือและอุปกรณ์ ปกติ 5 ปี ·
    คอมพิวเตอร์ 3 ปี · ยานพาหนะ 5 ปี

39. **หมวดที่ยังไม่ได้จัดหมวดใหญ่ ขึ้นคำเตือนตรงที่คีย์** — ไม่ต้องรัน SQL

    ร้านแจ้ง 5 ธ.ค. 2569 พร้อมภาพหน้าจอ: _"ในระบบจริง มีหมวดค่าใช้จ่ายที่ไม่ได้
    จัดอยู่ในประเภทหมวดค่าใช้จ่ายใหญ่ทางบัญชี"_ — ในภาพคือ `รับรอง` กับ
    `สินทรัพย์` ซึ่งขึ้นมาเป็นชื่อเปล่า ๆ ไม่มีหมวดใหญ่ต่อท้ายเหมือนหมวดอื่น

    หมวดที่แอดมินกด **+ เพิ่มตัวเลือกใหม่** ในช่องนี้ **เกิดมาโดยไม่มีหมวดใหญ่
    เสมอ** เงินที่ลงหมวดนั้นจะไม่ถูกหักออกจากกำไรในรายงานรายเดือน และไปรู้ตอน
    ปิดเดือน

    ตรวจที่ **ค่าใช้จ่าย → เพิ่มรายการ**:

    - เปิดช่อง **กลุ่มค่าใช้จ่าย** หมวดที่ยังไม่ได้จัดต้องขึ้นข้อความ
      _"ยังไม่ได้จัดหมวดใหญ่ · ไม่ถูกหักจากกำไร"_ ข้างชื่อ แทนที่จะว่างเปล่า
    - เลือกหมวดนั้น ต้องมี **คำเตือนสีแดงใต้ช่อง** บอกให้ไปกด "ตั้งหมวดใหญ่"
    - เลือกหมวดที่จัดไว้แล้ว **คำเตือนต้องหายไป**
    - ทั้งฟอร์มเพิ่มรายการและฟอร์มแก้ไขรายการเดิม

    หน้า **ตั้งหมวดใหญ่** นับและไฮไลต์หมวดพวกนี้อยู่แล้วตั้งแต่ 0098 แต่คนคีย์
    ค่าใช้จ่ายไม่ได้เปิดหน้านั้น — คำเตือนต้องอยู่ตรงที่มือกำลังทำงาน

40. **ใบงานที่ลงมือแล้วแต่ยังไม่ได้ตัดสต็อก ขึ้นแถบเตือนบนหัวใบ** — ไม่ต้องรัน SQL

    ร้านถาม 7 ธ.ค. 2569: _"ใบงานที่สถานะ กำลังติดตั้ง / รอส่งมอบ / ส่งมอบแล้ว
    แต่ยังไม่ได้ตัดสต็อก ให้มีการแจ้งเตือนไว้ตรงไหนดี"_ — ร้านเลือก **บนใบงานเอง**

    เสียหายสองทางพร้อมกัน: สต็อกบนจอมากกว่าของบนชั้น และใบที่ส่งมอบกับเก็บเงิน
    ครบแล้วเข้ารายงานรายเดือนเป็น **รายได้เต็ม ต้นทุนศูนย์** (ต้นทุนขายอ่านจาก
    ล็อตที่ใบงานตัดจริง ตั้งแต่ 0027) กำไรขั้นต้นเดือนนั้นจึงสูงเกินจริงเงียบ ๆ

    ตรวจที่ **ใบงาน** สักใบที่สถานะอยู่ขั้นที่สามขึ้นไป:

    - ยังไม่ได้กรอก **จำนวนที่ใช้จริง** → ต้องขึ้นแถบแดงบนหัวใบ
      _"งานนี้ลงมือแล้ว แต่ยังไม่ได้ตัดสต็อก"_ พร้อมจำนวนแถวที่ค้าง
    - กดปุ่ม **ไปที่ข้อมูลของช่าง** ต้องเลื่อนลงไปที่บล็อกของช่าง
    - กรอกครบแล้ว **บันทึก** → เปิดใบนั้นใหม่ แถบต้องหายไป
    - ใบที่สถานะยังอยู่สองขั้นแรก (จองแล้ว / รอ QC) **ต้องไม่ขึ้นแถบ**
    - ใบที่เป็น **งานบริการล้วน ต้องไม่ขึ้นแถบ** — ค่าแรง ไม่มีของให้ตัด

    **ตัดสินจากลำดับของสถานะ ไม่ใช่ชื่อ** — ขั้นที่ 3 ขึ้นไป (นับจาก 1) คือ
    ลงมือแล้ว ร้านเปลี่ยนชื่อสถานะเองได้ โค้ดจึงไม่เทียบชื่อเลย ถ้าวันหนึ่งร้าน
    **แทรกสถานะใหม่** เข้าไปก่อน "กำลังติดตั้ง" ต้องกลับมาดู `WORK_STARTED_INDEX`
    ใน `lib/domain/techQty.ts` อีกที

    แถบนี้อ่านจากของที่ **บันทึกแล้ว** ไม่ใช่สิ่งที่กำลังพิมพ์อยู่ — สต็อกตัดตอน
    กดบันทึก คำเตือนจึงต้องอยู่จนกว่าจะบันทึกจริง

    ━━ ป้ายบนรายการ ━━

    ร้านขอเพิ่ม 7 ธ.ค. 2569 ให้เห็นจากรายการด้วย แบบเดียวกับป้าย
    "ยังไม่แนบหลักฐาน" — เพราะแถบบนใบงานช่วยได้เฉพาะคนที่เปิดใบนั้นอยู่แล้ว
    ส่วนคนที่ยังไม่รู้ว่าใบไหนมีปัญหา ก็ไม่มีวันเปิดไปเจอ

    ป้ายแดง **ยังไม่ตัดสต็อก** (มีเลขต่อท้ายเมื่อค้างมากกว่าหนึ่งแถว) ต้องขึ้นที่:

    - **Book งาน** — บนแถว ข้าง ๆ ป้ายยังไม่แนบหลักฐาน
    - **แดชบอร์ด → งานล่าสุด** — ใต้ชื่อสินค้าของแถวนั้น

    ทั้งสองที่ต้องตอบตรงกันเสมอ และตรงกับแถบบนใบงาน: ใบที่กรอกจำนวนครบแล้ว
    ต้องไม่มีป้าย · ใบที่ยังอยู่สองสถานะแรกต้องไม่มีป้าย · งานบริการไม่นับ

    สีคนละสีโดยตั้งใจ — **เหลือง = ยังทำไม่เสร็จ** (ขาดสลิป) ·
    **แดง = ตัวเลขผิดไปแล้ว** (สต็อกและกำไรขั้นต้น)

41. **แก้สินค้าบนใบที่ตัดสต็อกไปแล้ว ต้องคืนของตัวเก่า** — ไม่ต้องรัน SQL
    เพื่อแก้โค้ด แต่ **ต้องรันคิวรีตรวจของเก่า** (อ่านอย่างเดียว ดูท้ายข้อ)

    ร้านแจ้งจากระบบจริง 7 ธ.ค. 2569 พร้อมภาพหน้าจอ: ใบงาน JT-PY-00158 ตัด
    `จอแอนดรอยด์ Sirocco S10 ขนาด 9"` ไป 1 ตัว (1 → 0) แล้วมีการแก้บรรทัดเป็น
    `Alpha Finnix จอแอนดรอยด์ TQ8 ขนาด 9"` — ระบบตัดตัวใหม่ให้ แต่**ไม่คืนตัวเก่า**
    ของเลยหายไปจากระบบทั้งที่ยังอยู่บนชั้น และตัวใหม่ถูกตัดจนติดลบ

    ━━ ทำไมถึงเกิด ━━

    `actual_qty` เก็บเป็น **ชื่อสินค้า → จำนวน** และไม่มีใครลบชื่อเก่าทิ้งตอน
    เปลี่ยนสินค้าบนบรรทัด ฟอร์มวาดช่องกรอกจากสินค้าปัจจุบันเท่านั้น ชื่อเก่าจึง
    **มองไม่เห็นบนจอ แต่ยังถูกส่งขึ้นไปทุกครั้งที่บันทึก**

    ตอนบันทึก ระบบเทียบ "ของเดิมที่เก็บไว้" กับ "ของที่ส่งมา" เพื่อหาว่าต้องขยับ
    สต็อกเท่าไหร่ — พอทั้งสองฝั่งมีชื่อเก่าเท่ากัน ผลต่างจึงเป็นศูนย์ ระบบสรุปว่า
    "ไม่มีอะไรเปลี่ยน" แล้วไม่คืนอะไรเลย

    ━━ แก้แล้วอย่างไร ━━

    ตัดชื่อที่ไม่อยู่บนบรรทัดทิ้งตอนประกอบข้อมูลส่งขึ้นเซิร์ฟเวอร์
    (`components/tickets/serialize.ts`) ใช้ตัวนับแถวเดียวกับที่ฟอร์มใช้วาด
    ช่องกรอก — แถวที่ส่งไปกับแถวที่คนกรอกจึงเป็นแถวเดียวกันเสมอ ครอบทุกทางที่
    ทำให้ของหลุดจากบรรทัด ทั้งเปลี่ยนสินค้า ถอดตำแหน่งฟิล์ม และเปลี่ยนเป็นงานบริการ
    และครอบทั้งปุ่ม **บันทึกใบงาน** กับปุ่ม **บันทึกข้อมูลของช่าง**

    ━━ ของที่พังไปแล้ว ซ่อมเองได้ ━━

    **ใบที่คีย์ค้างอยู่ จะคืนของให้เองตอนกดบันทึกครั้งต่อไป** เพราะของเดิมยังมี
    ชื่อนั้น แต่ของที่ส่งไปไม่มีแล้ว ผลต่างจึงเป็นบวกและระบบคืนให้ พร้อมลงประวัติ
    สต็อกเป็นรายการ `ใบงาน` ยอดบวก — ตรวจย้อนหลังได้

    วิธีซ่อม: รันคิวรีข้างล่าง (**อ่านอย่างเดียว ไม่แก้ข้อมูล**) แล้ว **เปิดใบงาน
    ที่ขึ้นมาทีละใบ กด "บันทึกใบงาน"** เท่านั้น ไม่ต้องแก้อะไรในใบ

    > อย่าซ่อมด้วย UPDATE ตรง ๆ ที่ตาราง `stock` — ถ้าคืนของด้วย SQL แต่ไม่ลบ
    > ชื่อที่ค้างออกจาก `actual_qty` ด้วย พอมีคนกดบันทึกใบนั้นทีหลัง ระบบจะคืน
    > ให้**ซ้ำอีกรอบ** ของก็จะเกินแทน

    ```sql
    set search_path = pos, public, extensions;

    with line as (
      select i.id,
             i.ticket_id,
             t.shop_id,
             i.category,
             i.actual_qty,
             coalesce(
               nullif(
                 array(
                   select distinct p.product
                     from ticket_item_positions p
                    where p.ticket_item_id = i.id
                      and coalesce(p.product, '') <> ''
                 ),
                 '{}'
               ),
               case when coalesce(i.sold, '') = '' then '{}'::text[] else array[i.sold] end
             ) as products
        from ticket_items i
        join tickets t on t.id = i.ticket_id
       where t.deleted_at is null
         and i.actual_qty is not null
         and i.actual_qty <> '{}'::jsonb
    )
    select l.ticket_id,
           l.shop_id,
           l.category,
           q.key   as product_never_returned,
           q.value as qty_still_deducted
      from line l
      cross join lateral jsonb_each_text(l.actual_qty) q
     where q.value ~ '^-?[0-9.]+
    ```

ไฟล์ SQL ทำให้โครงสร้างถูกต้อง แต่มีบางอย่างที่ระบบเดาแทนไม่ได้ ต้องมีคนตอบ
รายการนี้คือทั้งหมดที่ค้างอยู่ เรียงตามความเร่งด่วน

### ก่อนใช้งานจริงวันแรก

0. **รวมชนิดสินค้าที่ซ้ำกัน** — รัน `supabase/merge-duplicate-categories.sql`
   ครั้งเดียว: **บริการ → งานบริการ** และ **ลำโพง → เครื่องเสียง** (ร้านยืนยัน
   30 พ.ย. 2569 ว่าสองคู่นี้คือของเดียวกัน)

   ชื่อชนิดสินค้าถูกเก็บไว้ **แปดที่** ไม่ใช่แค่ทะเบียนสินค้า — รวมถึงชื่อช่าง
   รายหมวด หมายเหตุรายหมวด หมวดของงานแก้ และกฎค่าคอม สคริปต์ไล่ให้ครบทั้งแปด
   และ **รวม** ของที่ชนกันแทนที่จะทับ (ใบที่มีช่างทั้งสองหมวด ได้รายชื่อรวมกัน
   ใบที่มีหมายเหตุทั้งสองหมวด ได้ข้อความต่อกัน)

   ท้ายสคริปต์พิมพ์ตารางตรวจผล — ทั้งแปดบรรทัดต้องเป็น **0** ถ้าไม่ใช่ แปลว่า
   มีที่ที่ยังไม่ถูกไล่ ให้แจ้งก่อนใช้งานต่อ และอีกตารางหนึ่งจะขึ้นเฉพาะเมื่อมี
   กฎค่าคอมชื่อซ้ำกันหลังรวม — สคริปต์ไม่ลบให้ เพราะการลบกฎค่าคอมเงียบ ๆ แย่
   กว่าการเหลือไว้ให้คนเห็น ให้ไปลบตัวที่ไม่ใช้เองที่หน้าค่าคอมมิชชั่น

   ปลอดภัยเมื่อรันซ้ำ และรันทั้งก้อนเป็นรายการเดียว — ถ้าพังกลางทาง ไม่มีอะไร
   เปลี่ยนเลย

1. **ตั้งเจ้าของของแหล่งเงินแต่ละบัญชี** (0069) — การจัดการเงิน/บัญชี → แต่ละ
   บัญชีเลือก สาขา หรือ Finnix ตั้งต้นเป็น "สาขา" ทุกใบ ถ้าบัญชีที่เงินของ
   Finnix เข้าจริงยังไม่ถูกตั้ง ยอด "เหลือต้องจ่ายคืน Finnix" บนใบงาน (0084)
   จะขึ้นเต็มจำนวนเสมอ เพราะระบบมองว่ายังไม่มีเงินเข้าไปเลยสักบาท

2. **ตั้งชนิดของบัญชีเครื่องรูดบัตร (EDC)** (0064) — บัญชีที่ชนิดยังไม่ถูกตั้ง
   จะเลือกเป็นแหล่งรับเงินไม่ได้

3. **ชื่อแหล่งเงินที่ซ้ำกัน** — ถ้ามีสองบัญชีชื่อเดียวกันในสาขาเดียวกัน การจับคู่
   ชื่อจะเลือกใบแรกที่เจอเสมอ เปลี่ยนชื่อให้ต่างกันก่อน

4. **ผูกบัญชีเข้าระบบของเซลล์ขายส่ง** (0058) — ที่หน้า PO ไม่งั้นเซลล์จะเห็น
   กำหนดชำระของทั้งสาขาแทนที่จะเห็นเฉพาะของตัวเอง

5. **จัดหมวดใหญ่ให้หมวดที่ยังไม่ได้จัด** — ค่าใช้จ่าย → **ตั้งหมวดใหญ่**
   บรรทัดบนสุดบอกว่าเหลือกี่หมวด และหมวดที่ยังไม่ได้จัดถูกเรียงขึ้นก่อนพร้อม
   กรอบแดง

   ที่เห็นในระบบจริง 5 ธ.ค. 2569 สองหมวด:

   - `รับรอง` → **ค่าใช้จ่ายในการขาย** (ค่ารับรองลูกค้า เป็นค่าใช้จ่ายเพื่อให้
     ได้ยอดขาย ไม่ใช่ค่าบริหารสำนักงาน) · เก็บเป็นหมวดแยกไว้แบบนี้ถูกแล้ว
     เพราะสรรพากรจำกัดค่ารับรองที่หักได้ไม่เกิน 0.3% ของรายได้หรือทุนชำระแล้ว
     แล้วแต่อันไหนมากกว่า สูงสุด 10 ล้าน สำนักงานบัญชีต้องแยกตัวเลขนี้ออกมา
   - `สินทรัพย์` → **สินทรัพย์ถาวร (ไม่ใช่ค่าใช้จ่าย)** — **ต้องรัน
     `release-0102.sql` ก่อน** กลุ่มนี้ถึงจะมีให้เลือก

   เลือกแล้วบันทึกทันที และ **มีผลย้อนหลังทุกเดือน** — รายงานเดือนเก่าจะขยับ
   ตามด้วย ซึ่งเป็นสิ่งที่ต้องการ

### ภายในสัปดาห์แรก

5. **เติมวันที่ส่งของให้ PO ที่ยังค้างชำระ** (0076) — PO ที่ไม่มีวันส่งของจะไม่
   เข้ายอดค้างรับและไม่เข้ารายงานรายได้ หาใบที่ต้องเติมด้วย:

   ```sql
   select id, status, created_at::date
     from pos.orders
    where deleted_at is null and delivered_at is null
      and status in ('ค้างชำระ', 'จัดส่งแล้ว', 'ปิดงานแล้ว')
    order by created_at;
   ```

6. **เติมการรับเงินค่าประกันของกรมธรรม์เดิม** (0071) — กรมธรรม์ที่ขายก่อนรันไฟล์
   มียอดรับเงินเป็น 0 ทั้งหมด เพราะตอนนั้นยังไม่มีช่องให้กรอก

7. **ใบงานที่วันส่งงานอยู่ก่อนวันรับงาน** (0085, ผ่อนใน 0090) — ใบพวกนี้ยังเปิด
   อ่านได้ และตั้งแต่ 0090 บันทึกเรื่องอื่นได้ตามปกติตราบที่ไม่แตะวันที่ (ก่อน 0090
   บันทึกอะไรไม่ได้เลยจนกว่าจะแก้วันที่) หน้าใบงานขึ้นคำเตือนข้างช่องวันที่ให้คน
   ที่รู้วันจริงแก้ได้ หาไว้ล่วงหน้าได้ด้วย:

   ```sql
   select id, drop_off_date, pickup_date
     from pos.tickets
    where deleted_at is null and pickup_date <= drop_off_date
    order by drop_off_date;
   ```

8. **ค่าใช้จ่ายที่ติดจ่ายแล้วแต่ไม่ได้ลงวันที่** — เงินก้อนนั้นไม่ถูกนับในยอด
   คงเหลือของบัญชีไหนเลย เพราะวางลงในเส้นเวลาไม่ได้ การ์ดเงินสดย่อยขึ้นคำเตือน
   ให้แล้วเมื่อสาขานั้นมี แต่หาทีเดียวทุกสาขาได้ด้วย:

   ```sql
   select shop_id, doc_no, description, source, amount
     from pos.expenses
    where status = 'จ่ายแล้ว' and paid_at is null
    order by shop_id, id;
   ```

   ใส่วันที่จ่ายให้ครบ แล้วยอดจะเข้าที่เอง

### ไม่ต้องทำอะไร แต่ควรรู้

9. **สลิปของ PO ที่แนบไว้ก่อนหน้านี้ ไม่มีให้กู้** (0086) — ช่องแนบหลักฐาน
   การชำระเงินในใบ PO ไม่เคยอัปโหลดไฟล์จริงสักใบ มันเก็บแค่ชื่อไฟล์ไว้บนหน้าจอ
   แล้วทิ้งตอนรีเฟรช ตัวไฟล์จึงอยู่ที่เครื่องหรือแชทของคนที่แนบเท่านั้น ถ้าต้อง
   ใช้ย้อนหลัง ต้องขอจากคนนั้นแล้วแนบใหม่ (หลักฐาน**การจัดส่ง**ไม่กระทบ — ของ
   พวกนั้นอัปโหลดจริงมาตลอด แค่เปิดดูไม่ได้ ตอนนี้เปิดได้แล้ว)

10. **สถานะ PO เก่าไม่ถูกไล่คำนวณใหม่** (0081) — สถานะจะขยับมาถูกต้องเมื่อมี
    กิจกรรมถัดไปเกิดกับใบนั้น (บันทึกรายการ รับเงิน ส่งของ) ถ้าอยากให้ไล่ปรับ
    ทั้งหมดในครั้งเดียว ขอสคริปต์เพิ่มได้ — ตั้งใจไม่ใส่มาในไฟล์ เพราะมันจะทำให้
    สถานะของ PO เก่าหลายใบขยับพร้อมกันโดยไม่มีใครดู

11. **ใบงานเก่าที่ปิดแล้วยังไม่ถูกล็อก** — ดูหัวข้อถัดไป

## 5. Known follow-ups, not blockers

- **Old closed tickets are not locked.** The flag is set on save, so tickets
  finished before this release stay editable until someone saves them. To lock
  them in one go (check the count first):

  ```sql
  -- how many would be affected
  select count(*) from pos.tickets t
   where t.status = 'ส่งมอบแล้ว' and t.deleted_at is null and not t.locked;
  ```

  The paid-in-full half of the condition involves per-item discounts, which live
  in TypeScript (`lib/domain/tickets.ts`) — a SQL version would be a second copy
  free to drift. Ask for a one-off script if you want this; it should be written
  against the real data and reviewed, not guessed.

- **Playwright visual snapshots are stale.** The sidebar has one more entry, the
  ticket form is reordered and the installation sheet is now a table, so most
  images differ. Regenerate with `npm run test:e2e:update-snapshots` (it resets
  the LOCAL database — it does not touch anything hosted).
- **การรับเงินในใบงานและ PO ยังไม่ล้างแคชหน้า การจัดการเงิน/บัญชี.** ช่องโหว่
  เดียวกับที่ค่าใช้จ่ายเพิ่งแก้ไป (31 ต.ค. 2569): `saveTicket` กับการยืนยัน
  เงินเข้าของ PO ล้าง `/dashboard` แต่ไม่ล้าง `/money` และไม่มีใครล้าง
  `/daily-report` เลย ยอดของบัญชีธนาคารจึงอ่านได้สองค่าแบบเดียวกัน ตั้งใจไม่
  รวมมาในรอบนี้เพราะเงินสดย่อยรับเงินจากลูกค้าไม่ได้อยู่แล้ว (เป็นเงินทอนหน้า
  ร้าน) อาการที่ร้านแจ้งจึงมาจากฝั่งค่าใช้จ่ายทางเดียว — ขอให้แก้ต่อได้
- **No RLS/e2e coverage yet** for `expense_attachments`, `tickets`’ soft-delete columns,
  `ticket_items.interested` or the lock trigger. The lock trigger was proved by
  hand against a real database, inside a transaction that was rolled back.

       and q.value::numeric <> 0
       and (l.category = 'งานบริการ' or not (q.key = any (l.products)))

  order by l.ticket_id, q.key;

  ```

  ทุกแถวที่ออกมา = ของจำนวนนั้นถูกตัดไปแล้วและยังไม่ได้คืน รวมถึง JT-PY-00158
  ที่ร้านแจ้งมา เปิดใบแล้วกดบันทึก แล้วรันคิวรีซ้ำ — ต้องเหลือศูนย์แถว

  ━━ ตรวจว่าแก้แล้วจริง ━━

  เปิดใบงานที่ตัดสต็อกไปแล้วสักใบ เปลี่ยนสินค้าบนบรรทัดเป็นตัวอื่น กดบันทึก
  แล้วไปที่ **สต็อกสินค้า → ประวัติสต็อก** ต้องเห็นสองรายการคู่กัน: ตัวเก่า
  **ยอดบวก** (คืนเข้า) และตัวใหม่ **ยอดลบ** (ตัดออก)
  ```

42. **ขายส่ง → ปรับราคา: กรอกยอดใหม่ที่จะเรียกเก็บ และเหตุผลเป็นของบังคับ** —
    ไม่ต้องรัน SQL

    ร้านถาม 8 ธ.ค. 2569: _"ตรงปรับราคา ฉันจำไม่ได้ว่ามันคือราคาหลังปรับแล้ว
    หรือให้ใส่ราคาที่จะปรับเพิ่ม/ลด"_ แล้วสรุปว่า _"การใส่ยอดส่วนต่างยุ่งยาก
    เกินไป ปรับเป็นใส่ยอดเงินใหม่ที่จะเรียกเก็บดีกว่า แล้วบังคับให้ใส่เหตุผล
    ของผลต่างนั้นแทน"_

    ยอดที่ตกลงกับลูกค้าคือ **ยอดใหม่** ส่วนส่วนต่างเป็นเลขที่ต้องคิดเอาเองทุกครั้ง
    ระบบคิดแทนได้ก็ควรคิด

    ━━ ของที่เก็บในฐานข้อมูลไม่เปลี่ยน ━━

    ยังเก็บเป็น **ส่วนต่าง** เหมือนเดิม เพราะการอนุมัติ รายงานรายได้ และรายงาน
    รายเดือน อ่านตัวเลขนี้เป็นยอดที่หักออกมาตั้งแต่ 0050 — เปลี่ยนความหมายของ
    สิ่งที่เก็บไว้ จะทำให้ PO เก่าทุกใบอ่านผิดย้อนหลัง **การแปลงอยู่ที่ช่องกรอก
    ที่เดียว** ไม่ต้องแก้ข้อมูลเก่า และ PO เก่าเปิดมาก็อ่านถูกทันที

    ━━ ตรวจที่ ขายส่ง → เปิด PO สักใบ → ปรับราคา ━━

    - กด **เพิ่มรายการปรับราคา** ช่องยอดต้องขึ้น **ยอดที่เรียกเก็บอยู่ตอนนี้**
      มาให้เลย (ไม่ใช่ 0) แก้เป็นยอดที่ตกลงกับลูกค้าได้เลย
    - ใส่ยอดน้อยกว่าเดิม → ต้องขึ้นบรรทัดแดง
      _"จากยอดเดิม 10,000.00 — เก็บน้อยลง 500.00 บาท"_
    - ใส่ยอดมากกว่าเดิม → บรรทัดเขียว _"เก็บเพิ่มขึ้น …"_ (เช่น ตอนแรกเก็บขาด)
    - แถวที่ยังรออนุมัติ ต้องต่อท้ายว่า **(เมื่ออนุมัติแล้ว)** — ยอดยังไม่ขยับ
      จนกว่าผู้บริหารจะกด
    - **ปล่อยเหตุผลว่างแล้วกดบันทึก PO ต้องบันทึกไม่ได้** ขึ้นข้อความสีแดงทั้งใต้
      แถวและบนปุ่มบันทึก · ใส่เหตุผลแล้วบันทึกได้
    - แถวเปล่าที่ยังไม่ได้แก้ยอด **ไม่บังคับเหตุผล** — ยังไม่ได้กรอก ไม่ใช่
      ปรับราคาโดยไม่มีเหตุผล

    ถ้ามีหลายแถวในใบเดียว แต่ละแถวตอบคำถามเดียวกัน: **ถ้ารายการนี้มีผล จะเก็บ
    เงินได้เท่าไหร่** ยอดฐานของแถวหนึ่งคือยอดสินค้า หักของคืน หักส่วนต่างของ
    **แถวอื่น** ที่อนุมัติแล้ว

43. **บันทึกแล้วอยู่หน้าเดิม และบอกว่าบันทึกอะไรไป** — ไม่ต้องรัน SQL

    ร้านขอ 8 ธ.ค. 2569: _"ปรับทุกโมดูล ให้หลังจากกดบันทึก หรือมีการปรับแก้ไขแล้ว
    ให้ค้างอยู่หน้าเดิม ป้องกันการเด้งกลับหน้าอื่นแล้วหางานเดิมไม่เจอ อาจใช้วิธี
    แจ้งว่า ใบงาน ชื่อ.... ได้บันทึกแล้ว"_

    ━━ ที่เด้งจริง ๆ มีที่เดียว ━━

    **ขายส่ง** — `saveOrder` จบด้วย `redirect('/wholesale')` กดบันทึกทีไรก็หลุด
    กลับหน้ารายการ ตอนนี้อยู่ที่เดิมแล้ว และขึ้นข้อความ **"บันทึก PO แล้ว ·
    WS-CM-0091"** · ใบงานเลิกเด้งไปตั้งแต่ก่อนหน้านี้แล้ว

    **PO ใบใหม่เป็นข้อยกเว้นเดียวที่ URL ยังเปลี่ยน** — มันถูกเปิดที่
    `/wholesale/new` แล้วเพิ่งได้เลขที่จริง ถ้าไม่เปลี่ยน กดบันทึกอีกทีจะได้
    **ใบที่สอง** (ใบงานทำแบบเดียวกันมาก่อน)

    ━━ โมดูลที่เดิมเงียบ ตอนนี้บอกแล้ว ━━

    หน้าต่างที่ปิดลงไปเฉย ๆ ตอบไม่ได้ว่า "บันทึกสำเร็จ" หรือ "กดปิดไปเอง"
    ข้อความจึงเอ่ยชื่อของที่บันทึก ไม่ใช่แค่คำว่าสำเร็จ:

    - **ค่าใช้จ่าย** — เพิ่ม / แก้ไข / ลบ · _"บันทึกค่าใช้จ่ายแล้ว · เงินเดือน 96,000.00"_
    - **สต็อกสินค้า** — เบิกใช้ · แก้ไขสินค้า · ลบสินค้า · ปรับสต็อก
      (_"ปรับสต็อกแล้ว · ฟิล์ม 3M CRM 60% เหลือ 12.00"_)
    - **ทะเบียนลูกค้า** — บันทึก / ลบ · _"บันทึกลูกค้าแล้ว · คุณ เอ"_
    - **ค่าคอมมิชชั่น** — เพิ่มเกณฑ์

    ━━ ที่ไม่ได้ใส่ และทำไม ━━

    **จัดการสิทธิ์** — การกดสวิตช์เปิด/ปิดสิทธิ์เห็นผลที่ตัวสวิตช์เองอยู่แล้ว
    ข้อความเด้งทุกครั้งที่กดจะกลายเป็นเสียงรบกวน ส่วนการเพิ่มผู้ใช้ยังเตือนด้วย
    กล่องข้อความเหมือนเดิม เพราะมันบอกเรื่องที่ยาวกว่าหนึ่งบรรทัด (บัญชีเดิมของ
    Koolman หรือส่งคำเชิญทางอีเมล)

    ━━ ตรวจ ━━

    เปิด **ขายส่ง → PO สักใบ** กด **บันทึก PO** → ต้อง **ยังอยู่หน้าเดิม**
    และมีแถบเขียวขึ้นมาบอกเลขที่ใบ แล้วหายไปเอง · สร้าง **PO ใหม่** กดบันทึก →
    URL ต้องเปลี่ยนเป็นเลขที่จริง กดบันทึกซ้ำต้องไม่เกิดใบที่สอง

44. **สั่งพิมพ์บนมือถือได้แล้ว** — ไม่ต้องรัน SQL

    ร้านส่งคลิปหน้าจอ iPhone มาเมื่อ 15 ธ.ค. 2569: เปิดใบงาน #JT-CM-00854 กด
    **ใบงานขาย** → แถบเขียว _"บันทึกแล้ว"_ ขึ้น แล้วก็จบ ไม่มีหน้าต่างพิมพ์
    ไม่มีข้อความบอกอะไรเลย กดกี่ครั้งก็เหมือนเดิม

    ━━ ทำไม ━━

    Safari บน iPhone เปิดหน้าต่างพิมพ์ให้เฉพาะตอนที่คำสั่ง `window.print()`
    ถูกเรียก **ในจังหวะเดียวกับนิ้วที่แตะปุ่ม** เท่านั้น ถ้ามีการรออะไรคั่นก่อน
    — รอบันทึกขึ้นเซิร์ฟเวอร์ รอวาดใบที่จะพิมพ์ รอวาดรูปรายงาน — เบราว์เซอร์จะ
    ถือว่าหน้าเว็บสั่งพิมพ์เอง แล้ว**ทิ้งคำสั่งนั้นไปเงียบ ๆ** ไม่มีกล่อง
    ไม่มี error ไม่มีอะไรบอกคนกด

    บนคอมพิวเตอร์ไม่มีกฎนี้ โค้ดเดิมจึงทำงานถูกมาตลอด จนกระทั่งมีคนเปิดด้วยมือถือ

    ━━ ที่พังจริง และที่ไม่เคยพัง ━━

    | ปุ่ม                                                                  | เดิมบนมือถือ          |
    | --------------------------------------------------------------------- | --------------------- |
    | ใบงาน → ใบงานติดตั้ง / ใบงานขาย / ใบเซอร์วิส / ใบเคลม / เอกสารการเงิน | ไม่ทำงาน              |
    | ขายส่ง → ใบ PO / ใบส่งของ / จ่าหน้ากล่อง                              | ไม่ทำงาน              |
    | ขายส่ง → บันทึกการจัดส่ง แล้วออกใบส่งของ                              | บันทึกได้ แต่ใบไม่ออก |
    | สต็อก → รายงานสต็อก                                                   | ไม่ทำงาน              |
    | รายงานการเงิน รายวัน / รายเดือน                                       | ไม่ทำงาน              |
    | Book งาน → PDF · ขายส่ง → PDF · ค่าใช้จ่าย → PDF · สมุดบัญชี · รายได้ | **ใช้ได้มาตลอด**      |

    แถวสุดท้ายคือปุ่มที่สั่งพิมพ์ตรง ๆ ไม่มีอะไรคั่น — ซึ่งเป็นรูปแบบที่ถูกอยู่แล้ว

    ━━ แก้ยังไง ━━

    **ที่ไม่ต้องรออะไร → พิมพ์ทันทีในจังหวะที่แตะ** ใบที่จะพิมพ์ถูกวาดด้วย
    `flushSync` ซึ่งวาดเสร็จเดี๋ยวนั้น แทน `setTimeout` 50ms ที่เดาเวลาเอา
    (แม่นกว่าเดิมด้วย: วัดขนาดหน้ากระดาษหลังวาดเสร็จจริง ไม่ใช่หลังเดาว่าเสร็จ)

    **ที่ต้องรอ → แยกเป็นสองแตะ**

    - **ใบงาน** ถ้ามีของยังไม่บันทึก: แตะแรกบันทึกให้ แล้วขึ้น _"บันทึกแล้ว —
      กดปุ่มพิมพ์อีกครั้งเพื่อพิมพ์เอกสาร"_ แตะที่สองพิมพ์เลย
      ถ้าไม่มีอะไรค้าง แตะเดียวพิมพ์เหมือนเดิม
    - **ขายส่ง → บันทึกการจัดส่ง** ต้องรอเซิร์ฟเวอร์รับรอบจัดส่งก่อน บันทึกเสร็จแล้ว
      ขึ้น _"บันทึกการจัดส่งแล้ว — กด ใบส่งของ อีกครั้งเพื่อพิมพ์"_ และการกดครั้งนั้น
      พิมพ์เลย ไม่เปิดกล่องบันทึกการจัดส่งซ้ำ (ซึ่งจะเกิดถ้ายังส่งไม่ครบ)
    - **รายงานการเงิน** ใบพิมพ์คือรูปของหน้าจอ ซึ่งต้องวาดก่อนเสมอ แตะแรก
      ปุ่มเปลี่ยนเป็น **"พิมพ์เลย"** แตะที่สองพิมพ์ · รูปไม่ถูกทิ้งหลังพิมพ์
      ครั้งต่อไปจึงเหลือแตะเดียว และเตรียมใหม่เองเมื่อเปลี่ยนวัน/เดือน/สาขา

    กฎ **"ห้ามพิมพ์เอกสารของงานที่ยังไม่บันทึก"** (ร้านขอ 9 ต.ค. 2569) ยังอยู่ครบ
    การแยกเป็นสองแตะไม่ได้เปิดช่องให้พิมพ์ของที่ระบบยังไม่มี — และตัวเช็คไม่ได้
    พึ่งว่าเซิร์ฟเวอร์ตอบกลับมาทันไหม แต่เทียบกับสแนปช็อตของใบ ณ ตอนที่บันทึก
    ถ้าแก้อะไรต่อหลังบันทึก ก็กลับไปบันทึกก่อนอีกรอบ

    ━━ ตรวจ (ต้องตรวจบนมือถือจริง jsdom ตรวจแทนไม่ได้) ━━

    บน iPhone เปิด **ใบงานสักใบ** → แก้อะไรสักอย่าง → กด **ใบงานขาย** → ต้อง
    ขึ้น _"บันทึกแล้ว — กดปุ่มพิมพ์อีกครั้ง"_ → กดอีกครั้ง → **หน้าต่างพิมพ์ของ
    iOS ต้องเปิด** · เปิดใบที่ไม่ได้แก้อะไร กดครั้งเดียวต้องเปิดเลย ·
    **รายงานการเงิน → รายเดือน** กด **พิมพ์ / PDF** → ปุ่มเปลี่ยนเป็น
    **พิมพ์เลย** → กด → หน้าต่างพิมพ์ต้องเปิด

    ━━ ยังไม่ได้แก้ ━━

    ใบที่พิมพ์จากมือถือใช้การจัดหน้าของจอแคบ (รายงานการเงินจะได้รูปคอลัมน์เดียว
    ยาว ๆ บน A4) ถ้าอยากได้กระดาษหน้าตาเดียวกับที่พิมพ์จากคอม ต้องวาดใบพิมพ์ที่
    ความกว้างคงที่ ซึ่งเป็นงานแยกอีกชิ้น

45. **บอกเหตุผลเมื่อ "เข้าบัญชีของ Finnix แล้ว" เป็น 0** — ไม่ต้องรัน SQL

    ร้านส่งภาพหน้าจอมา 17 ธ.ค. 2569: ใบงานรับเงินเข้าแหล่งเงิน
    **"เงิน FINNIX - Kbank"** 3,000 แต่กล่องสรุปขึ้นว่า _เข้าบัญชีของ Finnix
    แล้ว 0.00_ และ _เหลือต้องจ่ายคืน Finnix_ เต็มจำนวน

    ━━ ตัวเลขไม่ได้ผิด แต่หน้าจอเงียบเกินไป ━━

    ระบบไม่ได้ดูจาก**ชื่อ**บัญชี มันดูจากช่อง **"เงินในบัญชีนี้เป็นของ"** ที่
    ตั้งไว้ใน **การจัดการเงิน/บัญชี** (0069) ซึ่งตั้งใจไม่เดาจากชื่อ เพราะบัญชี
    ของสาขาที่บังเอิญมีคำว่า FINNIX อยู่ในชื่อจะถูกเดาผิดทันที แล้วรายได้ของ
    สาขาจะหายไปกองอยู่ฝั่ง Finnix

    ทุกบัญชีเริ่มต้นเป็น **"ของสาขา"** เสมอ ถ้าไม่มีใครไปตั้ง ยอดนี้จะเป็น 0
    ตลอดไป — และ 0 ที่แปลว่า _ยังไม่มีใครตั้งค่า_ หน้าตาเหมือน 0 ที่แปลว่า
    _เงินยังไม่เข้า_ ทุกประการ

    ━━ แก้ยังไง ━━

    **ของที่ร้านต้องทำเอง (ไม่ต้องรอ deploy แก้ได้เดี๋ยวนี้):** เปิด
    **การจัดการเงิน/บัญชี** → แก้ไขแหล่งเงิน "เงิน FINNIX - Kbank" → ช่อง
    **"เงินในบัญชีนี้เป็นของ"** เลือก **Finnix** → บันทึก · ทำให้ครบทุกสาขาที่มี
    บัญชีของ Finnix · หลังจากนั้นใบงานเก่าทุกใบจะคิดให้ใหม่เองทันที ไม่ต้องแก้ใบงาน

    **ของที่โค้ดแก้ให้:** กล่องสรุปจะบอกเหตุผลแทนที่จะเงียบ ไม่มีบาทไหนถูก
    นับเพิ่มหรือลด เปลี่ยนแค่ข้อความ

    - จ่ายเข้าบัญชีที่ **ชื่อมีคำว่า Finnix แต่ยังตั้งเป็นเงินของสาขา** →
      _"แหล่งเงิน «ชื่อบัญชี» ยังตั้งเป็นเงินของสาขา เงินที่เข้าบัญชีนี้จึงไม่ถูก
      นับว่าเข้า Finnix"_ พร้อมลิงก์ไปหน้าการจัดการเงิน
    - สาขานั้น **ยังไม่มีบัญชีไหนตั้งเป็นของ Finnix เลย** →
      _"สาขานี้ยังไม่ได้ตั้งว่าแหล่งเงินไหนเป็นบัญชีของ Finnix ยอดนี้จึงเป็น 0 เสมอ"_
    - สาขาตั้งไว้ครบแล้ว แต่เงินก้อนนี้เข้าบัญชีสาขาจริง ๆ → **ไม่ขึ้นอะไร**
      เพราะ 0.00 คือคำตอบที่ถูกต้อง และ "เหลือต้องจ่ายคืน" คือสิ่งที่ตั้งใจให้เห็น

    ━━ ตรวจ ━━

    หลังตั้งเจ้าของบัญชีเป็น Finnix แล้ว เปิดใบงานใบเดิม → _เข้าบัญชีของ Finnix
    แล้ว_ ต้องเท่ากับยอดที่จ่ายเข้าบัญชีนั้น และคำเตือนต้องหายไป

46. **หมายเหตุในใบงานหายไปเอง โดยไม่มีใครลบ** — รัน `release-0103.sql` แล้วรัน
    `repair-0103-lost-meta.sql` เพื่อกู้ของที่หายไปแล้ว

    ร้านส่งภาพประวัติการใช้งานมา 22 ธ.ค. 2569: รายการ "แก้ไข ใบงาน" รายการเดียว
    แสดง `__meta` ก้อนเต็ม ๆ ถูกขีดฆ่าแล้วกลายเป็น **—** ในขณะที่ `Service`
    เพิ่งถูกติ๊กเพิ่มในรายการเดียวกัน ไม่มีใครตั้งใจลบอะไรเลย

    ━━ เกิดจากอะไร ━━

    หมายเหตุ · หมายเหตุแยกตามชนิดสินค้า · ของแถม · ผู้บันทึก · ผู้ตรวจ QC ·
    รูป QC · ลิงก์อัลบั้ม · ยืนยันการติดตั้ง — ของทั้งหมดนี้ไม่มีคอลัมน์ของตัวเอง
    ในตารางใบงาน มันถูกยัดรวมไว้ในคีย์สงวนชื่อ `__meta` ข้างใน `extras`

    ตัวโหลดฝั่งหน้าจอ **แกะ `__meta` ออก** แล้วกระจายเป็นฟิลด์ของใบงาน เพื่อให้
    โค้ดหน้าจออ่านง่าย ผลคือ `extras` ที่หน้าจอถืออยู่ **ไม่มี `__meta` เลย**

    ทางบันทึกแบบแคบ — ปุ่ม **"บันทึกข้อมูลเพิ่มเติม"** บนใบที่ปิดงานแล้ว และการ
    ติ๊ก/กรอกวันนัดในบล็อก **ข้อมูลเพิ่มเติม** — ส่ง `extras` ก้อนนั้นกลับไปตรง ๆ
    แล้ว `save_ticket_extras` เขียนทับ**ทั้งคอลัมน์** ข้อมูลครึ่งที่หน้าจอไม่เคย
    เห็นจึงหายทุกครั้งที่กด เงียบ ๆ ไม่มีคำเตือน

    การบันทึกใบงานเต็มใบ และ "บันทึกข้อมูลของช่าง" ไม่โดน เพราะสองทางนั้นประกอบ
    `__meta` ขึ้นใหม่ทุกครั้งอยู่แล้ว

    ━━ แก้ยังไง ━━

    **ด่าน 1 — ฝั่งหน้าจอ** `extrasForSave()` ประกอบ `__meta` กลับเข้าไปก่อนส่ง
    ทั้งสองจุด

    **ด่าน 2 — ฐานข้อมูล (0103)** `save_ticket_extras` เก็บ `__meta` เดิมไว้
    เมื่อก้อนที่ส่งมาไม่มี ทางเขียนที่เขียนอย่างอื่นไม่ได้ ไม่ควรลบครึ่งที่มันไม่
    ได้รับอนุญาตให้แตะ ด่านนี้กันทั้งแท็บเก่าที่ค้างในเบราว์เซอร์ของลูกน้อง และ
    โค้ดที่เขียนขึ้นใหม่ในอนาคต · ก้อนที่ส่ง `__meta` มาด้วยยังเขียนทับได้ตามปกติ
    และใบที่ไม่เคยมี `__meta` ก็ไม่ถูกสร้างคีย์ว่างขึ้นมาเอง

    ━━ กู้ของที่หายไปแล้ว ━━

    `activity_log` เก็บค่าเดิมของทั้งคอลัมน์ไว้ (`changes->'extras'->0`) ของที่
    หายจึงกู้คืนได้ครบ รัน **`supabase/repair-0103-lost-meta.sql`**

    ส่วน (1) อ่านอย่างเดียว ดูก่อนว่ามีกี่ใบและหายอะไรไป · ส่วน (2) กู้จริง ·
    ส่วน (3) ตรวจผล ควรเหลือ 0 แถว

    ตัวกู้ทำงาน**ทีละฟิลด์** และกู้เฉพาะฟิลด์ที่ _ตอนนี้ว่าง แต่เมื่อก่อนไม่ว่าง_
    ใบที่มีคนไปพิมพ์หมายเหตุใหม่หลังของเก่าหายแล้ว จะไม่ถูกทับ (ทดสอบแล้วบน
    ฐานข้อมูลเครื่อง: 3 ใบเข้าเงื่อนไข กู้จริง 2 ใบ ข้ามใบที่พิมพ์ใหม่แล้ว 1 ใบ)

    ━━ ตรวจ ━━

    เปิดใบที่ปิดงานแล้วและมีหมายเหตุ → กด **บันทึกข้อมูลเพิ่มเติม** → รีเฟรช →
    หมายเหตุและของแถมต้องยังอยู่ครบ · ในหน้า **ประวัติการใช้งาน** รายการนั้นต้อง
    ไม่มี `__meta` โผล่มาเป็นสิ่งที่ถูกแก้อีกต่อไป

## 4. หลังขึ้นระบบ — งานที่ต้องทำด้วยมือ

ไฟล์ SQL ทำให้โครงสร้างถูกต้อง แต่มีบางอย่างที่ระบบเดาแทนไม่ได้ ต้องมีคนตอบ
รายการนี้คือทั้งหมดที่ค้างอยู่ เรียงตามความเร่งด่วน

### ก่อนใช้งานจริงวันแรก

0. **รวมชนิดสินค้าที่ซ้ำกัน** — รัน `supabase/merge-duplicate-categories.sql`
   ครั้งเดียว: **บริการ → งานบริการ** และ **ลำโพง → เครื่องเสียง** (ร้านยืนยัน
   30 พ.ย. 2569 ว่าสองคู่นี้คือของเดียวกัน)

   ชื่อชนิดสินค้าถูกเก็บไว้ **แปดที่** ไม่ใช่แค่ทะเบียนสินค้า — รวมถึงชื่อช่าง
   รายหมวด หมายเหตุรายหมวด หมวดของงานแก้ และกฎค่าคอม สคริปต์ไล่ให้ครบทั้งแปด
   และ **รวม** ของที่ชนกันแทนที่จะทับ (ใบที่มีช่างทั้งสองหมวด ได้รายชื่อรวมกัน
   ใบที่มีหมายเหตุทั้งสองหมวด ได้ข้อความต่อกัน)

   ท้ายสคริปต์พิมพ์ตารางตรวจผล — ทั้งแปดบรรทัดต้องเป็น **0** ถ้าไม่ใช่ แปลว่า
   มีที่ที่ยังไม่ถูกไล่ ให้แจ้งก่อนใช้งานต่อ และอีกตารางหนึ่งจะขึ้นเฉพาะเมื่อมี
   กฎค่าคอมชื่อซ้ำกันหลังรวม — สคริปต์ไม่ลบให้ เพราะการลบกฎค่าคอมเงียบ ๆ แย่
   กว่าการเหลือไว้ให้คนเห็น ให้ไปลบตัวที่ไม่ใช้เองที่หน้าค่าคอมมิชชั่น

   ปลอดภัยเมื่อรันซ้ำ และรันทั้งก้อนเป็นรายการเดียว — ถ้าพังกลางทาง ไม่มีอะไร
   เปลี่ยนเลย

1. **ตั้งเจ้าของของแหล่งเงินแต่ละบัญชี** (0069) — การจัดการเงิน/บัญชี → แต่ละ
   บัญชีเลือก สาขา หรือ Finnix ตั้งต้นเป็น "สาขา" ทุกใบ ถ้าบัญชีที่เงินของ
   Finnix เข้าจริงยังไม่ถูกตั้ง ยอด "เหลือต้องจ่ายคืน Finnix" บนใบงาน (0084)
   จะขึ้นเต็มจำนวนเสมอ เพราะระบบมองว่ายังไม่มีเงินเข้าไปเลยสักบาท

2. **ตั้งชนิดของบัญชีเครื่องรูดบัตร (EDC)** (0064) — บัญชีที่ชนิดยังไม่ถูกตั้ง
   จะเลือกเป็นแหล่งรับเงินไม่ได้

3. **ชื่อแหล่งเงินที่ซ้ำกัน** — ถ้ามีสองบัญชีชื่อเดียวกันในสาขาเดียวกัน การจับคู่
   ชื่อจะเลือกใบแรกที่เจอเสมอ เปลี่ยนชื่อให้ต่างกันก่อน

4. **ผูกบัญชีเข้าระบบของเซลล์ขายส่ง** (0058) — ที่หน้า PO ไม่งั้นเซลล์จะเห็น
   กำหนดชำระของทั้งสาขาแทนที่จะเห็นเฉพาะของตัวเอง

5. **จัดหมวดใหญ่ให้หมวดที่ยังไม่ได้จัด** — ค่าใช้จ่าย → **ตั้งหมวดใหญ่**
   บรรทัดบนสุดบอกว่าเหลือกี่หมวด และหมวดที่ยังไม่ได้จัดถูกเรียงขึ้นก่อนพร้อม
   กรอบแดง

   ที่เห็นในระบบจริง 5 ธ.ค. 2569 สองหมวด:

   - `รับรอง` → **ค่าใช้จ่ายในการขาย** (ค่ารับรองลูกค้า เป็นค่าใช้จ่ายเพื่อให้
     ได้ยอดขาย ไม่ใช่ค่าบริหารสำนักงาน) · เก็บเป็นหมวดแยกไว้แบบนี้ถูกแล้ว
     เพราะสรรพากรจำกัดค่ารับรองที่หักได้ไม่เกิน 0.3% ของรายได้หรือทุนชำระแล้ว
     แล้วแต่อันไหนมากกว่า สูงสุด 10 ล้าน สำนักงานบัญชีต้องแยกตัวเลขนี้ออกมา
   - `สินทรัพย์` → **สินทรัพย์ถาวร (ไม่ใช่ค่าใช้จ่าย)** — **ต้องรัน
     `release-0102.sql` ก่อน** กลุ่มนี้ถึงจะมีให้เลือก

   เลือกแล้วบันทึกทันที และ **มีผลย้อนหลังทุกเดือน** — รายงานเดือนเก่าจะขยับ
   ตามด้วย ซึ่งเป็นสิ่งที่ต้องการ

### ภายในสัปดาห์แรก

5. **เติมวันที่ส่งของให้ PO ที่ยังค้างชำระ** (0076) — PO ที่ไม่มีวันส่งของจะไม่
   เข้ายอดค้างรับและไม่เข้ารายงานรายได้ หาใบที่ต้องเติมด้วย:

   ```sql
   select id, status, created_at::date
     from pos.orders
    where deleted_at is null and delivered_at is null
      and status in ('ค้างชำระ', 'จัดส่งแล้ว', 'ปิดงานแล้ว')
    order by created_at;
   ```

6. **เติมการรับเงินค่าประกันของกรมธรรม์เดิม** (0071) — กรมธรรม์ที่ขายก่อนรันไฟล์
   มียอดรับเงินเป็น 0 ทั้งหมด เพราะตอนนั้นยังไม่มีช่องให้กรอก

7. **ใบงานที่วันส่งงานอยู่ก่อนวันรับงาน** (0085, ผ่อนใน 0090) — ใบพวกนี้ยังเปิด
   อ่านได้ และตั้งแต่ 0090 บันทึกเรื่องอื่นได้ตามปกติตราบที่ไม่แตะวันที่ (ก่อน 0090
   บันทึกอะไรไม่ได้เลยจนกว่าจะแก้วันที่) หน้าใบงานขึ้นคำเตือนข้างช่องวันที่ให้คน
   ที่รู้วันจริงแก้ได้ หาไว้ล่วงหน้าได้ด้วย:

   ```sql
   select id, drop_off_date, pickup_date
     from pos.tickets
    where deleted_at is null and pickup_date <= drop_off_date
    order by drop_off_date;
   ```

8. **ค่าใช้จ่ายที่ติดจ่ายแล้วแต่ไม่ได้ลงวันที่** — เงินก้อนนั้นไม่ถูกนับในยอด
   คงเหลือของบัญชีไหนเลย เพราะวางลงในเส้นเวลาไม่ได้ การ์ดเงินสดย่อยขึ้นคำเตือน
   ให้แล้วเมื่อสาขานั้นมี แต่หาทีเดียวทุกสาขาได้ด้วย:

   ```sql
   select shop_id, doc_no, description, source, amount
     from pos.expenses
    where status = 'จ่ายแล้ว' and paid_at is null
    order by shop_id, id;
   ```

   ใส่วันที่จ่ายให้ครบ แล้วยอดจะเข้าที่เอง

### ไม่ต้องทำอะไร แต่ควรรู้

9. **สลิปของ PO ที่แนบไว้ก่อนหน้านี้ ไม่มีให้กู้** (0086) — ช่องแนบหลักฐาน
   การชำระเงินในใบ PO ไม่เคยอัปโหลดไฟล์จริงสักใบ มันเก็บแค่ชื่อไฟล์ไว้บนหน้าจอ
   แล้วทิ้งตอนรีเฟรช ตัวไฟล์จึงอยู่ที่เครื่องหรือแชทของคนที่แนบเท่านั้น ถ้าต้อง
   ใช้ย้อนหลัง ต้องขอจากคนนั้นแล้วแนบใหม่ (หลักฐาน**การจัดส่ง**ไม่กระทบ — ของ
   พวกนั้นอัปโหลดจริงมาตลอด แค่เปิดดูไม่ได้ ตอนนี้เปิดได้แล้ว)

10. **สถานะ PO เก่าไม่ถูกไล่คำนวณใหม่** (0081) — สถานะจะขยับมาถูกต้องเมื่อมี
    กิจกรรมถัดไปเกิดกับใบนั้น (บันทึกรายการ รับเงิน ส่งของ) ถ้าอยากให้ไล่ปรับ
    ทั้งหมดในครั้งเดียว ขอสคริปต์เพิ่มได้ — ตั้งใจไม่ใส่มาในไฟล์ เพราะมันจะทำให้
    สถานะของ PO เก่าหลายใบขยับพร้อมกันโดยไม่มีใครดู

11. **ใบงานเก่าที่ปิดแล้วยังไม่ถูกล็อก** — ดูหัวข้อถัดไป

## 5. Known follow-ups, not blockers

- **Old closed tickets are not locked.** The flag is set on save, so tickets
  finished before this release stay editable until someone saves them. To lock
  them in one go (check the count first):

  ```sql
  -- how many would be affected
  select count(*) from pos.tickets t
   where t.status = 'ส่งมอบแล้ว' and t.deleted_at is null and not t.locked;
  ```

  The paid-in-full half of the condition involves per-item discounts, which live
  in TypeScript (`lib/domain/tickets.ts`) — a SQL version would be a second copy
  free to drift. Ask for a one-off script if you want this; it should be written
  against the real data and reviewed, not guessed.

- **Playwright visual snapshots are stale.** The sidebar has one more entry, the
  ticket form is reordered and the installation sheet is now a table, so most
  images differ. Regenerate with `npm run test:e2e:update-snapshots` (it resets
  the LOCAL database — it does not touch anything hosted).
- **การรับเงินในใบงานและ PO ยังไม่ล้างแคชหน้า การจัดการเงิน/บัญชี.** ช่องโหว่
  เดียวกับที่ค่าใช้จ่ายเพิ่งแก้ไป (31 ต.ค. 2569): `saveTicket` กับการยืนยัน
  เงินเข้าของ PO ล้าง `/dashboard` แต่ไม่ล้าง `/money` และไม่มีใครล้าง
  `/daily-report` เลย ยอดของบัญชีธนาคารจึงอ่านได้สองค่าแบบเดียวกัน ตั้งใจไม่
  รวมมาในรอบนี้เพราะเงินสดย่อยรับเงินจากลูกค้าไม่ได้อยู่แล้ว (เป็นเงินทอนหน้า
  ร้าน) อาการที่ร้านแจ้งจึงมาจากฝั่งค่าใช้จ่ายทางเดียว — ขอให้แก้ต่อได้
- **No RLS/e2e coverage yet** for `expense_attachments`, `tickets`’ soft-delete columns,
  `ticket_items.interested` or the lock trigger. The lock trigger was proved by
  hand against a real database, inside a transaction that was rolled back.
