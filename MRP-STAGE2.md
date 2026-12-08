# MRP — Stage 2 (planning engine)

Stage 2 adds the time-phased MRP engine on top of the stage 1 master data. Everything here reads the same
Firestore database and the same Google Sheets the app already uses; no existing screen, collection or
behaviour is changed.

## What is new

| Area | Where |
| --- | --- |
| Engine action `plan` (net requirements, explosion, lead-time offset, suggested orders, exceptions) | `api/mrp-plan.ts` |
| Planning inputs: stock snapshot, reservations, confirmed supply | `src/mrp/screens/InventoryView.tsx` → tab «المخزون والحجوزات» |
| Run parameters, KPIs, run history and comparison with the previous run | `src/mrp/screens/RunMrpView.tsx` → tab «تشغيل MRP» |
| Time-phased requirements per material (expandable buckets) | `src/mrp/screens/RequirementsView.tsx` |
| Suggested purchase requisitions grouped by supplier | `src/mrp/screens/ProcurementView.tsx` |
| Suggested production orders with material readiness | `src/mrp/screens/ProductionView.tsx` |
| Exception list with quantities, department and recommended action | `src/mrp/screens/ExceptionsView.tsx` |

## New collections (same database, prefixed, nothing else touched)

- `mrp_inventory` — planning snapshot of stock per item/warehouse (book, quality, blocked, in transit).
- `mrp_reservations` — stock promised to another order; removed from availability.
- `mrp_receipts` — expected purchase orders, production orders and transfers with their arrival date.
- `mrp_runs` — one header per MRP run (number, time, parameters, summary) so runs can be compared.

## How the numbers are produced

1. Gross requirements per material and date: independent demand from demand lines, plus dependent demand
   from the planned order releases of its parents (multi-level explosion, scrap and yield applied per BOM line).
2. Net requirement per time bucket = safety stock + gross − opening stock − scheduled receipts in the bucket.
3. Available stock = book − quality − blocked − open reservations.
4. Planned quantity = net requirement, raised to MOQ, rounded up to the lot multiple, capped at the maximum
   order quantity (policy selectable per run: MOQ, lot-for-lot, fixed multiple, period grouping).
5. Release date = need date moved back by the lead time in working days on the planning calendar
   (holidays and shutdowns excluded). Purchase lead time comes from the supplier record when it exists.
6. Suggested purchase requisitions and production orders are produced from the planned receipts.

All of this runs on the server. The browser only sends the snapshot and renders the result; nothing is written
back to inventory, purchasing or production.

## Assumptions shown in the UI (stage 2)

1. Demand comes primarily from the manual production plan and Excel import; the sales-sheet import is a
   secondary, unconfirmed source until the sheet is confirmed to hold open future orders rather than dispatches.
2. No MTS/MTO stock segregation: planning runs on quantities only; customer-specific stock is not treated as
   allocated until an allocation record exists.
3. No capacity data: the system reports material availability only and shows capacity as «غير مهيأة».

## Importing from Excel (stock snapshot, materials, BOM, demand)

All four import screens read the file in the browser first and show a report before anything is saved:

1. **Accepted / rejected / warnings** counters, and the number of rows in the file.
2. **Every rejected row** with its sheet row number, the code it carried, and the reason it was rejected
   (empty code, unreadable quantity, unreadable date, duplicate component, quantity not greater than zero, ...).
   Nothing is dropped silently: a row is either accepted or listed with a reason.
3. **Warnings** for rows that were accepted but need a look: padded codes, a status or type that was not
   recognised and fell back to a default, a duplicate code where the last row wins, a component code that
   does not exist in the material master.

The same file is handled whether it was exported in Arabic or English: Arabic-Indic digits, thousand
separators, units written inside the quantity cell («12,000 كجم»), negative amounts in parentheses,
dd/mm/yyyy dates and Excel date serials are all read correctly, and unit names are converted to the
material's base unit when a matching alternative unit is recorded on the material.

## What stage 3 will add

Approval and conversion of requisitions into purchase orders, production order confirmation, subcontracting,
inter-warehouse transfers, and a live read of stock from the warehouse screens instead of the planning snapshot.
