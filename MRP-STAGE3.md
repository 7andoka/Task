# MRP — stage 3: from proposal to approved action

Stage 3 adds the four areas that turn an MRP run into work a person can approve: procurement,
production, subcontracting and stock transfers. Everything starts as a proposal. Nothing is issued,
moved or confirmed without the approval of a user who holds the right permission.

## The one rule that governs the whole stage

A plan never writes anything. `Run MRP` only calculates. The proposals it produces are shown in the
four screens below, and a person approves them one by one. Approval records a decision; it does not
move stock, issue a final purchase order, or confirm production.

## 1. Procurement — `المشتريات`

Path: **MRP → تخطيط المشتريات**.

1. Requisitions arrive grouped per supplier, with net requirement, suggested quantity, the quantity
   covered by a stock transfer, the purchase quantity left, lead time, required delivery date,
   suggested order date and priority.
2. The user may change the quantity, but a reason is required whenever the quantity differs from the
   suggestion; the reason is stored with the line.
3. **اعتماد** records the approval with the approving user and time.
4. **تحويل** creates a draft order in the existing supplier-orders screen (`purchase_orders`) with
   status `Pending Approval`, quantity as approved, price zero, and a note naming the item, the need
   date and the MRP run. The final purchase order is still issued from that screen by the responsible
   user — never automatically by MRP.
5. **رفض** records a rejection with a reason.

Approving or converting needs the procurement approval right (see *Approval rights*).

## 2. Production — `الإنتاج`

Path: **MRP → تخطيط الإنتاج**.

Each suggested order shows quantity, start date (need date moved back by the production lead time on
the working calendar), completion date, priority, and material readiness computed at the start date:

- **جاهز للمواد** — every component is available at the start date.
- **نقص مواد** — components are missing; the screen names each one with required, available and
  short quantity, one click on the count opens the list.
- **متأخر** — the start date is already in the past.
- **معرّض للتأخير** — the quantity exists in total but part of it arrives from a receipt after the
  start date.

**اعتماد وإنشاء أمر** creates a draft work order (`mrp_work_orders`) with its number, readiness and
the missing components frozen at approval time. Capacity is still marked **غير مهيأة** and the module
does not claim the line is free.

## 3. Subcontracting — `التشغيل لدى الغير`

Path: **MRP → التشغيل لدى الغير**.

For every item whose procurement type is *subcontract* and that is short in the run, the module
proposes an order to the processor, listing the materials to send (from the BOM explosion) with
required quantities and the available quantity of each.

After approval the screen tracks, per order and per material line: sent, processed, returned, loss,
the balance still held outside the company and the loss percentage. The balance is
`sent − returned − loss` for the item and `sent − consumed` for each material. The screen refuses a
returned-plus-loss figure larger than what was sent.

This stock is held outside the company and is kept separate from in-house warehouse stock: nothing on
this screen moves warehouse quantities.

## 4. Stock transfers — `التحويلات المخزنية`

Path: **MRP → التحويلات المخزنية**.

When an item is short in the store that needs it but has a surplus in another store, the run proposes
a transfer **before** proposing a purchase, and reduces the purchase quantity by the transferred
amount.

- Transfer quantity = the surplus in the source store, where the surplus is what remains after keeping
  that store's safety stock. Safety stock is never proposed for transfer.
- Each proposal shows source store, destination store, quantity, available at source, safety kept,
  transfer lead time (default 2 days, `transferLeadTimeDays` in the MRP settings), the date the
  transfer must happen by, and the purchase quantity before and after.
- **اعتماد** records the decision only. The actual stock movement is done from the warehouse screen;
  MRP never executes it.

## Approval rights

The app grants permissions per page, so the module keeps its own approval table in
`mrp_settings/approval_rules`: for each area, the roles and departments that may approve. Admin may
always approve. Defaults:

| Area | Roles | Departments |
| --- | --- | --- |
| Procurement | Admin, Manager, Warehouse Manager | Procurement, Purchasing |
| Production | Admin, Manager, Warehouse Manager | Production |
| Transfers | Admin, Manager, Warehouse Manager | Warehouse |
| Subcontracting | Admin, Manager | Production, Procurement |

A user without the right sees the list but the approve buttons are disabled with the reason shown.
Change the table by writing the document; no code change is needed.

## Collections added in stage 3

| Collection | Holds |
| --- | --- |
| `mrp_requisitions` | one row per run / supplier / item / need date, with adjusted quantity, reason, status and the draft order number |
| `mrp_transfers` | the transfer proposals and their approval state |
| `mrp_work_orders` | draft work orders created by approving a production proposal |
| `mrp_subcontract_orders` | subcontract orders with materials, sent, processed, returned and loss quantities |
| `purchase_orders` | **existing** collection: receives the draft order created on approval |

## Assumptions and limits

1. **Capacity is not configured**, so production readiness covers materials only.
2. **MTS/MTO stock is not segregated**: planning is on quantities; customer-specific stock is not
   treated as allocated.
3. **Destination store** for a transfer is the material's storage location when it matches an existing
   store, otherwise the store holding the largest available quantity. If the company needs a fixed
   production store per item, that value should be set on the material master (storage location).
4. **Transfer lead time** defaults to 2 days for every item; there is no per-route lead time yet.
5. **Subcontract prices** are not part of the module: the processor's charge is not calculated or
   posted anywhere.
6. Nothing in stage 3 writes a stock movement, a receipt or a financial document.
