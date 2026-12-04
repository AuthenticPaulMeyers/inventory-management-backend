
# AGENTS.md — StockFlow Engineering Guide

## 1. Project Overview
**StockFlow** is a cloud-based Inventory and Sales Management SaaS designed for small and medium-sized enterprises (SMEs) in Malawi, starting with general retail shops (groceries and mini-markets).

It is built on the **MERN stack** as a **Modular Monolith** by a two-developer team:
- **Frontend:** React.js, Tailwind CSS, React Router, TanStack Query
- **Backend:** Node.js, Express.js, Mongoose, MongoDB Atlas (Replica Set)
- **Auth & Security:** JWT, `bcrypt`, Zod, `helmet`, `express-rate-limit`
- **Testing & Docs:** Jest/Vitest, Supertest, Swagger/OpenAPI

MVP scope intentionally excludes live payment gateway APIs (payments are recorded as `CASH`, `AIRTEL_MONEY`, `TNM_MPAMBA`, or `BANK`), double-entry accounting, offline-first sync, and multi-branch transfers.

---

## 2. Non-Negotiable Engineering Rules

1. **Strict Multi-Tenancy (`businessId` Scoping):**
   - Every tenant-owned collection (`users`, `categories`, `products`, `inventoryTransactions`, `sales`) belongs to a `businessId`.
   - Always derive `businessId` from the authenticated JWT (`req.user.businessId`) in the service layer—never trust `businessId` sent in request bodies or URL params.
   - Never query or mutate tenant records without `businessId` filtering.

2. **Immutable Stock Ledger (No Direct Quantity Edits):**
   - Never update `Product.quantity` directly via a generic product edit endpoint (`PATCH /api/v1/products/:id`).
   - Every stock change must create an `inventoryTransactions` record capturing `quantityChange`, `balanceAfter`, `type` (`INITIAL`, `PURCHASE`, `SALE`, `REFUND`, `DAMAGED`, `EXPIRED`, `ADJUSTMENT`), `userId`, and `reason`.

3. **Atomic Multi-Document Transactions:**
   - Operations that touch multiple documents or must succeed/fail together—such as recording a sale (`sales` + `products.quantity` decrement + `inventoryTransactions` entry) or processing a refund—must run inside a MongoDB session transaction (`session.startTransaction()`).

4. **Historical Price Snapshots on Sales:**
   - Embed `name`, `sku`, `unitCostPrice`, and `unitSellingPrice` inside each `sale.items` entry at checkout time. Historical revenue and gross profit ($\text{Revenue} - \text{COGS}$) must not change when a product's current price is updated later.

5. **Role-Based Access Control (RBAC):**
   - Supported roles: `OWNER`, `MANAGER`, `ASSISTANT` (Sales Assistant).
   - Enforce permissions via `authorize(...roles)` middleware on routes and verify business rules (such as discounts and refunds) in services.
   - `ASSISTANT` has view-only product access, can record sales, and has limited dashboard/report visibility; `OWNER` controls employees and business settings.

6. **Three-Layer Backend Separation:**
   - **Routes (`*.routes.js`):** Define paths, attach auth/RBAC/rate-limit/validation middleware, map to controllers.
   - **Controllers (`*.controller.js`):** Parse HTTP inputs, call service methods, return consistent JSON envelopes.
   - **Services (`*.service.js`):** Implement business rules, tenant isolation, transactions, and aggregations.
   - **Models (`*.model.js`):** Define Mongoose schemas, indexes, and validation constraints.

---

## 3. Repository & Module Layout

```text
backend/
├── src/
│   ├── config/
│   │   ├── database.js
│   │   └── environment.js
│   ├── modules/
│   │   ├── auth/
│   │   ├── products/
│   │   ├── inventory/
│   │   ├── sales/
│   │   ├── employees/
│   │   └── reports/
│   ├── middleware/
│   │   ├── authenticate.js
│   │   ├── authorize.js
│   │   ├── rateLimiter.js
│   │   └── errorHandler.js
│   ├── validators/
│   ├── utils/
│   ├── app.js
│   └── server.js
└── tests/

```

---

## 4. API & Response Conventions

* Base prefix: `/api/v1`
* Auth header: `Authorization: Bearer <token>`
* List query params: `?page=1&limit=20&search=...&sort=...`
* Success response shape:
```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 0 }
}

```


* Error response shape:
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable explanation"
  }
}

```



---

## 5. How Agents Should Work in This Repo

* Read the relevant module's model, service, controller, routes, and Zod validators before making changes.
* Keep changes scoped to the active development phase (Phase 1: Planning/Schemas/Repo -> Phase 2: Auth/Employees/RBAC -> Phase 3: Products/Inventory -> Phase 4: Sales/Refunds -> Phase 5: React Frontend/Analytics -> Phase 6: Testing/Deployment).
* Add or update integration tests (`Supertest` + `Jest`/`Vitest`) whenever changing API endpoints, RBAC rules, or stock/sales transaction logic.
* Do not introduce microservices, external payment gateways, or offline sync engines unless explicitly requested as a post-MVP expansion.

```

---

### `SKILLS.md`

```markdown
# SKILLS.md — StockFlow Agent Capabilities & Playbooks

This file defines specialized engineering playbooks for coding agents working on **StockFlow**. Follow the matching skill whenever executing tasks in that domain.

---

## Skill 1: Multi-Tenant & RBAC Guardrails
**When to use:** Creating or modifying any endpoint, service method, Mongoose schema, or React route/view.

**Playbook:**
1. Confirm the Mongoose schema includes a required, indexed `businessId` field (and compound uniqueness where applicable, such as `{ businessId: 1, sku: 1 }`).
2. Ensure `authenticate` middleware runs before `authorize` and controller execution so `req.user` (`userId`, `businessId`, `role`) is available.
3. Pass `req.user.businessId` explicitly into every service call; never accept `businessId` from `req.body` or `req.query` as the authority for tenant scope.
4. Check role permissions against the RBAC matrix (`OWNER`, `MANAGER`, `ASSISTANT`) and return HTTP `403` when unauthorized.

---

## Skill 2: Atomic Inventory & Sales Transactions
**When to use:** Implementing or modifying sale creation, sale refunds/cancellations, initial product stock, or stock adjustments (`PURCHASE`, `DAMAGED`, `EXPIRED`, `ADJUSTMENT`).

**Playbook:**
1. Open a MongoDB session and run writes inside a transaction (`withTransaction` or `startTransaction` / `commitTransaction` / `abortTransaction`).
2. When recording a sale:
   - Validate all items belong to `businessId` and have sufficient `quantity` (`product.quantity >= item.quantity`).
   - Snapshot `name`, `sku`, `unitCostPrice`, and `unitSellingPrice` into `sale.items`.
   - Compute line subtotals, discounts, and `totalAmount` deterministically on the server.
   - Decrement `product.quantity` and insert an `inventoryTransactions` record with `type: "SALE"` and `quantityChange: -qty`.
3. When recording a refund or stock adjustment:
   - Update `product.quantity` and append an immutable `inventoryTransactions` entry with accurate `balanceAfter` and `reason`.
4. Ensure any error aborts the transaction cleanly so stock and sales never drift out of sync.

---

## Skill 3: Request Validation & Error Handling
**When to use:** Adding or updating REST endpoints under `/api/v1/**`.

**Playbook:**
1. Define Zod schemas for `body`, `params`, and `query` inputs (including positive integers for quantities, non-negative MWK prices, valid enums for payment methods and adjustment types, and pagination bounds).
2. Reject invalid inputs early with structured `400` / `422` responses rather than letting raw Mongoose errors leak to clients.
3. Map domain errors (e.g., duplicate SKU, insufficient stock, invalid state transition, missing resource) to clear error codes and HTTP status codes via `errorHandler.js`.

---

## Skill 4: Sales Analytics & Reporting Calculations
**When to use:** Building or updating `/api/v1/reports/overview`, `/api/v1/reports/sales`, or the React dashboard.

**Playbook:**
1. Scope all aggregations to `businessId` and exclude `REFUNDED` sales from active revenue/profit unless explicitly reporting refunds.
2. Calculate metrics accurately from persisted sale snapshots and product levels:
   - **Revenue:** Total money generated from completed sales (after discounts).
   - **COGS (Cost of Goods Sold):** Sum of `item.unitCostPrice * item.quantity` across completed sales.
   - **Gross Profit:** $\text{Revenue} - \text{COGS}$.
   - **Low-Stock Products:** Active products where `quantity <= reorderLevel`.
3. Restrict sensitive financial/cost breakdowns in UI and API responses according to user role (`ASSISTANT` gets limited operational views).

---

## Skill 5: Frontend Data Fetching & POS UX (React + TanStack Query)
**When to use:** Building pages, forms, tables, receipts, and dashboards in the React + Tailwind CSS frontend.

**Playbook:**
1. Use React Router for navigation and TanStack Query for fetching, caching, pagination, and cache invalidation after mutations (e.g., invalidating `products`, `inventory`, and `reports` after recording a sale).
2. Format currency clearly in **MWK** (Malawian Kwacha) and support all MVP payment methods (`Cash`, `Airtel Money`, `TNM Mpamba`, `Bank Transfer`).
3. Prevent accidental double submissions on POS checkout and stock adjustment forms by disabling submit buttons while mutations are pending.
4. Keep UI responsive on both desktop and mobile/tablet screens used in retail shops.

---

## Skill 6: API Integration & Security Testing
**When to use:** Writing tests in `tests/` or verifying security controls before deployment.

**Playbook:**
1. Test tenant isolation: verify Business A cannot read, update, or refund Business B's products, sales, or inventory transactions.
2. Test RBAC enforcement: verify `ASSISTANT` is blocked from restricted management/refund/employee endpoints and `OWNER` controls work as expected.
3. Test transactional integrity: verify failed mid-sale validation or insufficient stock rolls back stock deductions completely.
4. Verify `helmet`, CORS, rate limiting on auth endpoints, and password hashing (`bcrypt`) are active.
