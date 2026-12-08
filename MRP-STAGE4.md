# MRP — stage 4: dashboard, simulation, reports and roles

Stage 4 adds the four remaining pieces of the specification: the KPI dashboard (§11), the planning
simulation (§12), the exportable reports (§15) and the department roles (§16) wired to the approval
table built in stage 3.

Nothing here writes to stock, purchase orders or production orders. The dashboard and the reports read
the last run; the simulation runs the same engine on a copy of the inputs and stores only numbers.

## 1. Dashboard — `لوحة التحكم`

Path: **MRP → لوحة التحكم** (the default tab).

Four KPI groups, all computed from the current run and the live inputs:

- **Inventory**: total stock quantity, usable quantity (after quality and blocked), stock by category
  (raw, packaging, semi-finished, finished, spare parts, consumables), items above the maximum stock,
  items with no category.
- **MRP**: total requirements, net requirements, shortage items, critical shortages (a shortage on an
  item whose release date is already late), purchase requisitions, planned production orders and
  quantity, delayed purchase orders, production orders at risk, exceptions and errors, transfer
  proposals, subcontract orders, planned purchase quantity after transfers.
- **Procurement**: open purchase orders (read from the app's own `purchase_orders`), those waiting for
  approval, average supplier lead time, supplier count.
- **Production**: planned quantity, orders ready, orders with material shortage, draft work orders.

Three indicators are deliberately shown as **غير مهيأة** rather than guessed: inventory value (the app
holds no stock prices), slow-moving inventory (no item movement history), suggested purchasing value
(no prices), overdue suppliers and on-time delivery percentage (no delivery history), capacity
utilisation and plan attainment (no capacity data and no recorded actual output).

Charts: demand and planned orders over time with a **daily / weekly / monthly** switch, and the eight
largest shortages by item. Both use the same numbers shown in the tables, and the period switch only
re-groups the dates — it never re-plans.

## 2. Simulation — `المحاكاة`

Path: **MRP → المحاكاة**.

The user builds a scenario from the current inputs and runs it against the same engine:

| Control | Effect |
| --- | --- |
| Demand change % | multiplies every requirement line (e.g. +20% production plan, −15% sales) |
| Safety stock change % | multiplies the safety stock of every material |
| Supplier delay (days) | added to every material and supplier lead time |
| Horizon / bucket / lot sizing | passed to the run as usual |
| Stop an item (code) | removes that item's demand lines, e.g. a stopped line or product |

The result is compared with the base plan on thirteen numbers: total and net requirements, shortage
items, planned purchase orders and quantity, planned production orders and quantity, late orders,
exceptions, errors, transfer proposals and subcontract orders. Each row shows the delta and the
percentage, coloured by whether the change is worse or better.

A scenario can be named and saved (`mrp_simulations`) with its inputs, the base numbers and the
scenario numbers, so several scenarios can be compared later against the same base run. A simulation
never touches real balances, purchase orders or production orders, and the estimated cost is not
calculated because MRP items carry no prices.

## 3. Reports — `التقارير`

Path: **MRP → التقارير**. Fifteen reports, each exported to Excel from the same run numbers:

1. Material requirements
2. Net requirements
3. Raw materials shortage
4. Packaging shortage
5. Production planning (with readiness and missing components)
6. Purchase requisitions (with adjustments, reasons, status and the draft order number)
7. Open purchase orders (from the app's own orders)
8. Supplier delivery schedule (from confirmed receipts)
9. Inventory projection (per item and period)
10. Excess inventory (above maximum stock)
11. Safety stock
12. MRP exceptions
13. Subcontracting materials (sent, consumed, balance outside)
14. Spare parts planning
15. Slow moving inventory — **not available**: the app records no item movement history. The row says
    so instead of exporting an empty file.

## 4. Roles — `الأدوار والصلاحيات`

Path: **MRP → الأدوار والصلاحيات**.

Shows what the signed-in user may approve in each of the four areas, and lets an Admin edit the table:
per area, which roles (from the app's role list) and which departments may approve. It is stored in
`mrp_settings/approval_rules` and is the same table the stage 3 screens check before enabling an
approve button. Admin always approves everywhere.

The app gates access to the module at page level (`mrp` permission on the user). This table adds the
department-level split the specification asks for without changing the app's permission system.

## What stage 4 does not do

1. No cost or price calculation anywhere: MRP items carry no prices, so value, cost estimate and
   purchasing value stay not configured.
2. No capacity model: utilisation and plan attainment stay not configured.
3. No delivery performance: supplier on-time percentage and overdue suppliers stay not configured.
4. No item movement history, so slow-moving stock cannot be reported yet.
5. The dashboard, the reports and the simulation read the last run in the browser session; they do not
   persist a run snapshot beyond `mrp_runs` (header) and `mrp_simulations` (scenario numbers).
