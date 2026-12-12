# Nagar · Boutique Management (MCA Mini Project)

A web platform for **Nagar**, a saree retail and tailoring boutique: a **public website** for customers and a
private **management dashboard** for the shop team (inventory, tailoring jobs, paper-bill transactions,
team and work, reports), with role-based access.

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router) + TypeScript, plain CSS (responsive, light/dark) |
| Backend | NestJS 11 + TypeScript (REST API, JWT login, role guard) |
| Database | Prisma ORM + SQLite (file database, no server needed). Switchable to PostgreSQL, see below |

---

## Run it (Windows / macOS / Linux)

**Only requirement: [Node.js](https://nodejs.org) 20 or newer.** No database server and no Docker.

```bash
git clone https://github.com/YashSukheja/D_miniproject.git
cd D_miniproject
npm run setup     # installs everything, creates the database and loads demo data (first time only)
npm run dev       # starts the API (port 4000) and the website (port 3000)
```

Open **http://localhost:3000**. The public website opens first; click **Staff login**.

### Demo logins (password for all: `nagar123`)

| Role | Email |
|---|---|
| Admin / owner | owner@nagar.test |
| Manager | manager@nagar.test |
| Employee | employee@nagar.test |
| Inventory staff | inventory@nagar.test |
| Tailor | tailor@nagar.test |

The login page also lists them; click one to fill the form.

### Useful commands

| Command | What it does |
|---|---|
| `npm run setup` | First-time install + database + demo data |
| `npm run dev` | Start backend and frontend together |
| `npm run reset-db` | **Erase all data** and reload the demo data (handy before a presentation) |

If port 3000 or 4000 is busy, close the other app using it, or change `PORT` in `backend/.env`
and `NEXT_PUBLIC_API_URL` in `frontend/.env.local`.

---

## Features

### Public website (DFD process 7.0)
Home, services (sarees, ready-made clothing, fabric, tailoring, alterations), gallery, opening hours,
location and contact. No online selling, cart or payments (out of scope for version 1).

### Dashboard
* **Overview**: shop stock, today's sales, pending jobs and expenses at a glance; low-stock alerts; today's desk
  (ready for collection, overdue, due today/tomorrow); pending and overdue jobs; recent stock movements and transactions.
* **Inventory**: ready-made stock, shop fabric and **customer material custody** kept separate; add items; record
  receipts, returns and adjustments; **bulk import (CSV)**; low-stock alerts; full movement history with filters;
  item detail; export stock list.
* **Tailoring**: jobs with customer details, garment type, measurements, design notes and **design image upload**,
  assigned tailor, due date and the workflow **Created → Assigned → In progress → Completed → Delivered**.
  Material planning (shop or customer fabric), issue, consumption and return. Advances at booking. Timeline of every change.
* **Transactions & reports**: paper-bill records (retail sales, tailoring income, customer advances, business
  expenses), job **settlement** that applies advances once, daily summary, stock report, employee-work report,
  CSV export.
* **Team & work**: employee directory, assign tasks, task status and notes, employee profile with role permissions,
  add employees and manage access (owner only).
* Global search (stock, jobs, bills, people), alerts bell, **dark mode**, **mobile layout**,
  **printable job slip and bill** (print or save as PDF).

### Business rules (enforced on the backend)
1. **Customer-owned fabric never reduces shop inventory.** It lives in a separate custody store.
2. **Creating a job only plans material.** Shop stock is deducted **only when material is issued**; recording
   consumption of issued material never deducts again. Stages cannot be skipped.
3. **Every stock change records quantity, date, employee and reason** (StockMovement). Quantities cannot be edited
   directly and stock can never go negative.
4. **Tailoring income and retail sales are separate** transaction types.
5. **Advances are unearned until settlement**, and each advance is applied to exactly one settlement.
6. **Permissions are checked by the backend** on every request (role read fresh from the database).
7. **No profit calculation** in version 1 (no payroll either).

### Roles

| Action | Owner | Manager | Employee | Inventory | Tailor |
|---|:-:|:-:|:-:|:-:|:-:|
| View overview, stock, team directory | ✓ | ✓ | ✓ | ✓ | ✓ |
| Add items, receipts, bulk import, issue material | ✓ | ✓ | | ✓ | |
| Receive / return customer fabric | ✓ | ✓ | ✓ | ✓ | |
| Create jobs, record bills, settle jobs | ✓ | ✓ | ✓ | | |
| Assign tailors and tasks | ✓ | ✓ | | | |
| Update job progress and measurements | ✓ | ✓ | ✓ | | ✓ (own jobs only) |
| Record material consumption | ✓ | ✓ | | ✓ | ✓ (own jobs only) |
| See prices, advances and bills | ✓ | ✓ | ✓ | | |
| Reports (daily, employee-work) | ✓ | ✓ | | | |
| Add employees, change roles, deactivate | ✓ | | | | |

---

## How the code maps to the project document

**Level 1 DFD processes → backend modules** (`backend/src/`)

| DFD process | Module |
|---|---|
| 1.0 Authenticate & Authorise | `auth/` (JWT login, global `AuthGuard` + `@Roles`) |
| 2.0 Manage Inventory | `inventory/` + `common/stock.ts` (the only place stock changes) |
| 3.0 Manage Tailoring Jobs | `jobs/` |
| 4.0 Record Transactions | `transactions/` |
| 5.0 Assign Work & Employees | `users/`, `tasks/` |
| 6.0 Generate Reports | `reports/` |
| 7.0 Public Website | `frontend/app/page.tsx` |

**Data stores → database tables** (`backend/prisma/schema.prisma`)

| Data store | Table(s) |
|---|---|
| D1 Users & Roles | `User` |
| D2 Stock Items | `Item` |
| D3 Stock Movements | `StockMovement` |
| D4 Customer Custody | `CustodyMaterial` |
| D5 Tailoring Jobs | `Job`, `JobMaterial`, `JobEvent` |
| D6 Transactions / Advances | `Transaction` |
| D7 Tasks | `Task` |

### Project structure
```
D_miniproject/
├── backend/            NestJS API
│   ├── prisma/         schema.prisma (data model) + seed.ts (demo data)
│   ├── src/            one folder per module (see table above)
│   └── uploads/        design reference images
├── frontend/           Next.js app
│   ├── app/            pages: public site, login, dashboard/*, print/*
│   ├── components/     shared UI
│   └── lib/            API client, auth, formatting
└── package.json        setup / dev scripts for both
```

### Differences from the document (and why)
* **SQLite instead of PostgreSQL**, so the project runs on any computer with only Node.js. To use PostgreSQL,
  change `provider = "sqlite"` to `"postgresql"` in `backend/prisma/schema.prisma`, set `DATABASE_URL` in
  `backend/.env`, and run `npm run setup` again.
* **Design images are stored in `backend/uploads/`** instead of managed cloud object storage (no account needed).

### API quick reference
All endpoints are under `http://localhost:4000/api` and need `Authorization: Bearer <token>` from `POST /auth/login`
(except `/health`). Main routes: `/auth`, `/users`, `/tasks`, `/items`, `/movements`, `/custody`, `/jobs`,
`/transactions` (+ `/transactions/settle`), `/reports/{overview,daily,stock,employee-work,alerts}`, `/search`.
Usable from Postman.

---
*Names, quantities and amounts in the demo data are illustrative.*
