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