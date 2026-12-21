# Job Cards & Vendor Credit Bills — Design

**Date:** 2026-12-19
**Branch:** `feature/job-cards` (from `fix/pending-items`, which holds the roles/users work not yet on `master`)
**Status:** Implemented 2026-12-19 (approved by owner 2026-12-19: vendor bills paid in full only; un-settle admin-only)
**Builds on:** `2026-06-02-garage-crm-design.md`

---

## 1. Intent

Match how the workshop actually works:

1. A vehicle arrives → **open a job** for it.
2. While working → **add the services/repairs** done.
3. Parts bought from an outside auto shop for that vehicle → **record them against the job as a vendor credit bill.** These are *not* garage expenses; the customer pays for them on the job's bill, and the garage owes the shop until it settles.
4. At any time → **see unsettled vendor bills**, per job/vehicle and overall.
5. Work finished → **create the bill** (one per job) and **print it** for the customer.

Today the app has no job concept (the bill is the only record), expenses can't be linked to a vehicle, and nothing tracks money owed to parts shops.

## 2. Goals, non-goals, anti-goals

**Goals**
- A **Jobs** page showing which vehicles are in the workshop and their status.
- One job = one vehicle visit = many services + any outside parts = **one bill**.
- Outside parts flow onto the customer's bill automatically, at cost.
- A **Vendor Bills** page: what the garage owes which shop, filterable to unsettled; settle with one action.
- Garage profit and the 50/25/25 split are **not inflated** by parts the customer merely reimburses.
- Vehicle visit history: a vehicle's past jobs are listable.

**Non-goals (this phase)**
- Parts inventory / stock.
- Markup on outside parts (they go on the bill at cost; the bill line can still be edited before the bill is sent).
- Labour time tracking, assigning jobs to individual mechanics.
- Supplier master data (vendor is a free-text name with autocomplete from previous entries).
- Changing or migrating existing invoices; the standalone **Invoices → Add new** flow stays for walk-in sales.

**Anti-goals — this fails if:**
- Outside parts show up in **Expenses** or reduce/inflate the **profit split**.
- A job can produce two bills, or a vendor part is billed twice.
- Settling a vendor bill or creating a job bill can't be traced to who did it.

## 3. Owner decisions (from conversation, 2026-12-19)

- Outside parts are **not** main expenses; they are **credit bills from outside vendors, paid by the customer**.
- **One bill per job.** A job includes **multiple services**.
- **Change 2026-12-21:** outside parts are **not added to the customer's bill** at all. They are tracked on the job only, as shop credit bills to settle. This supersedes "customer pays for them on the job's bill" (§1 step 3, §2 goal 3, §6.1 part lines, §6.5 Parts section). Create bill lists the job's services only and is refused when the job has none. The P&L service-share logic (§6.2) stays for bills created before this change, which still carry part lines; new bills have `partsTotal` 0.

## 4. Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | **New `Job` record.** Services and vendor bills attach to the job; **Create bill** generates the invoice from them at the end | New pages to build (Jobs list, Job detail, Vendor Bills). Bills only exist once work is done, so bill numbers aren't used up by cancelled jobs, and invoices/P&L/print stay as they are | **Recommended** |
| B | **Draft invoice = job.** Add job fields (mileage, complaint, job status) to the invoice; a draft invoice is an open job | Less new UI, but a bill number is taken the moment a car arrives, the invoice form (due date, payment method) gets in the way while working, and "open jobs" is really "draft invoices" — confusing for the mechanic | Rejected |
| C | Link expenses to vehicles and add a paid/unpaid flag to Expenses | Smallest change, but contradicts the decision that outside parts are **not** expenses, and gives no job/workshop view | Rejected |

## 5. Data model

### 5.1 `Job` (new, collection `jobs`)
```
Job {
  jobNumber: String            // 'JOB-YYYYMM-NNN', sequence per month, like INV- numbers
  client:   ObjectId → Client  (required)
  vehicle:  ObjectId → Vehicle (required; must belong to client)
  status:   enum ['open', 'waiting_parts', 'completed', 'billed', 'cancelled'] default 'open'
  openedAt: Date (default now)
  completedAt: Date
  mileage:  Number             // odometer at check-in (optional)
  complaint: String            // what the customer reported (optional)
  services: [{ name: String (required), description: String, quantity: Number (default 1), price: Number (required) }]
  notes:    String
  invoice:  ObjectId → Invoice // set by Create bill; at most one
  createdBy: ObjectId → Admin
  removed, created, updated
}
```
Status flow: `open ⇄ waiting_parts → completed → billed`; `cancelled` from `open`/`waiting_parts` only (and only if it has no vendor bills, or all are removed). `billed` and `cancelled` are final. Re-opening a `completed` job back to `open` is allowed until it's billed.

### 5.2 `VendorBill` (new, collection `vendorbills`) — an outside part bought for a job
```
VendorBill {
  job:        ObjectId → Job (required)
  vendor:     String (required)        // shop name, e.g. 'Lanka Auto Parts'
  description: String (required)       // the part, e.g. 'Front brake pads'
  amount:     Number (required, > 0)   // what the shop charged
  billDate:   Date (default today)
  reference:  String                   // shop's bill/receipt number
  status:     enum ['unsettled', 'settled'] default 'unsettled'
  settledAt:  Date
  settledBy:  ObjectId → Admin
  createdBy:  ObjectId → Admin
  removed, created, updated
}
```
Vendor bills **never** appear in Expenses and are **never** summed by the P&L directly.

### 5.3 `Invoice` (existing) — additions
- `job: ObjectId → Job` (optional; set only for bills created from a job).
- Item lines gain `kind: enum ['service', 'part'] default 'service'`.
- `partsTotal: Number default 0` — sum of `part` lines, computed on create/update like `subTotal`.

## 6. Behaviour

### 6.1 Create bill from a job
`POST /api/job/bill/:id` (job must be `completed`, not already billed):
- Lines: each service → `{ kind: 'service', itemName: name, description, quantity, price }`; each non-removed vendor bill → `{ kind: 'part', itemName: description, description: 'Supplied by <vendor>', quantity: 1, price: amount }`.
- Invoice: `client`, `vehicle`, `job`, `date = today`, `expiredDate = today + 30d` (existing default), `status: 'draft'`, `taxRate: 0`, notes copied from the job; numbering as existing invoices.
- Job → `status: 'billed'`, `invoice` set. Guarded so a double click or retry can't create a second bill (check-and-set on `invoice: null`).
- The user lands on the new bill, where the existing flows apply unchanged: edit while draft, mark paid / record payment, **Print Bill**.

After billing, the job's services and vendor bills are **read-only** (the bill is the place to correct prices). Vendor bills can still be **settled** after billing.

### 6.2 Profit and the split (P&L)
**Decision needing approval.** Customer payments include money for outside parts that the garage passes on to the shop. Counting it as revenue would inflate profit and the partners' and mechanic's shares.

**Proposed:** the P&L counts only the **service share** of each customer payment:
`revenue from a payment = amount × (1 − invoice.partsTotal / (invoice.total − invoice.discount))`
A fully paid job bill therefore contributes exactly its services total; a partial payment contributes proportionally. Bills with no parts (including all existing invoices) are unaffected (`partsTotal = 0`). Vendor bills and their settlement never touch the P&L.

*Rejected alternative:* count full payments as revenue and deduct vendor bills when settled. Simple, but if the customer pays in January and the shop is settled in February, January's profit split is overpaid and February's underpaid.

### 6.3 Vendor bills
- Added from the job page while the job is not `billed`/`cancelled`. Vendor name autocompletes from previous vendor bills.
- **Vendor Bills page:** list with filters *Unsettled / Settled / All*, vendor, and date range; header shows **total unsettled**; a summary of unsettled totals **per vendor**. Each row links to its job (job number, plate, customer) and shows whether that job's bill has been paid by the customer — so the garage can see "customer has paid us, we still owe the shop".
- **Settle:** sets `status: 'settled'`, `settledAt = now`, `settledBy`. Admin can un-settle (mistake correction).
- Job page shows its vendor bills with an unsettled subtotal.

### 6.4 Permissions

| Action | Admin | Mechanic |
|---|---|---|
| Open job, edit details/services, change status | ✅ | ✅ |
| Add / edit vendor bills on an unbilled job | ✅ | ✅ |
| Settle a vendor bill | ✅ | ✅ (mechanic pays shops day to day) |
| Un-settle a vendor bill, delete a vendor bill | ✅ | ❌ |
| Cancel a job | ✅ | ✅ (only without vendor bills) |
| Delete a job | ✅ (only if not billed) | ❌ |
| Create bill from job | ✅ | ✅ |

Existing invoice rules still apply to the generated bill (mechanic can't edit once sent/paid; can't delete).

### 6.5 Printed bill
For bills with a `job`: show **Job No.**, **Mileage** and the customer's complaint under the vehicle block, and split the line items into **Services** and **Parts** sections, each with a subtotal, then the grand total. Bills without a job print exactly as today.

### 6.6 Screens

```
Sidebar:  Dashboard · Jobs · Customers · Vehicles · Invoices · Quote · Payments · Expenses · Vendor Bills · (admin items)

Jobs                                             [+ Open job]
[Open ▾ status filter]  [search plate / customer]
JOB-202612-004  WP CAB-1234  Toyota Hilux  Kamal Perera   Waiting parts   opened 17 Dec   Unsettled LKR 12,500.00
JOB-202612-003  …                                           Open

Job JOB-202612-004 — WP CAB-1234 Toyota Hilux (Kamal Perera)    status: [Waiting parts ▾]
 Mileage 84,200 · Complaint: grinding noise when braking
 Services                                            [+ Add service]
   Brake service        1 × LKR 4,500.00
 Outside parts (vendor bills)                        [+ Add part]
   Front brake pads — Lanka Auto Parts  LKR 12,500.00  Unsettled  [Settle]
 Totals: services LKR 4,500.00 · parts LKR 12,500.00 · bill LKR 17,000.00
                                       [Mark completed]  →  [Create bill]
```
- **Open job:** pick customer → vehicle (only that customer's, with quick-add like the invoice form), mileage, complaint.
- **Vehicles:** row action **Jobs** opens the Jobs list filtered to that vehicle (visit history).

## 7. Constraints

- Node 20.9.0; existing Express/Mongoose/React/Ant Design patterns (custom controllers like `expenseController`, `requireRole`, `canModifyInvoice`).
- No change to existing invoice numbering, payment recording (`recordInvoicePayment`) or the invoice lock.
- Money via `calculate` (currency.js) on the backend.
- Tests: `node:test` unit + `TEST_DATABASE` integration (existing pattern); never against Atlas.

## 8. Impact on other work

- **Playwright plan** (`2026-12-17`): not started. After this lands, add `jobs.spec` and `vendor-bills.spec`, and extend `print.spec` and `dashboard.spec` (parts excluded from revenue). Recorded in the manifest.
- The three known spec gaps (#13) are independent and can be done before or after.

## 9. Calls made by the builder (owner to check)

1. Dedicated Job record (Approach A) rather than draft invoices.
2. **P&L counts only the service share of customer payments** (§6.2).
3. Outside parts go on the bill **at cost**; prices can be edited on the draft bill.
4. Mechanic can settle vendor bills; only admin can un-settle or delete.
5. Vendor is free text with autocomplete, not a supplier list.
6. Job numbers `JOB-YYYYMM-NNN`.
7. Standalone invoices stay available for walk-in sales.

## 10. Left to the builder

- Exact layout of the Job detail page within Ant Design (cards vs. descriptions).
- Status filter defaults on the Jobs page (proposed: all except `billed`/`cancelled`).
