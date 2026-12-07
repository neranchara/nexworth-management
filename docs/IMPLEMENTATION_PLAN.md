# Nexworth Master Implementation Board (Linear-Sync)

> [!IMPORTANT]
> **Primary Source of Truth (Linear):** [linear.app/nexstra/project/nexworth-e592eb9b83b5/issues](https://linear.app/nexstra/project/nexworth-e592eb9b83b5/issues) (Team `Nextra`, Project `Nexworth` — migrated from Jira)  
> **In-repo agent sync (this file):** Every coding agent (Cursor / Claude / Codex / Copilot / Antigravity / etc.) MUST create/update task cards in **Linear** (do **not** create new cards in Jira or `docs/jira-cards/`), keep statuses synced here, and follow Solo Simplified Git Flow.

---

## Agent Sync Contract (อ่านก่อนลงมือ)

| สถานะในบอร์ดนี้ | ความหมาย | Agent ทำอะไร |
|-----------------|----------|--------------|
| `[DONE IN CODE] ✅` | มี implementation ใน repo แล้ว | **ห้ามสร้างซ้ำ** — ถ้าจะแตะต้องเป็น bugfix / harden / test เท่านั้น และขออนุญาตก่อนแก้ function เดิม |
| `[PARTIAL] ⚠️` | มีของแล้วแต่ยังไม่ครบ AC | ทำเฉพาะ **ช่องว่างที่ระบุ** ใน Sub-Tasks ที่ยัง `[ ]` |
| `[PLANNED] 📅` | ยังไม่เริ่ม / ยังไม่มีของหลัก | สร้างใหม่ได้ตาม AC + สร้าง/อัปเดตการ์ดบน **Linear** (`Nexworth`) พร้อม label `Version`, `Module`, `Feature Area` |
| `[NEEDS VERIFY] 🔎` | โค้ดมี แต่ยังไม่ยืนยันบน staging/E2E | ห้าม rewrite — ทำ verification / handover QA |

**กฎกันงงระหว่าง Agent**

1. ก่อนเริ่มงาน: อ่าน Epic/Story นี้ + grep โค้ดว่าของมีแล้วหรือยัง (model/route/UI)
2. หนึ่ง branch = หนึ่ง ticket (`feature/NEX-xxx` จาก `main`) — Solo Simplified Flow
3. ระหว่างทำ: tick `[x]` ทีละข้อเมื่อเสร็จจริง ห้ามติ๊กยก Epic ทั้งก้อนถ้า verify ไม่ครบ
4. ถ้าพบว่าสถานะในไฟล์นี้ผิดจากโค้ด: **แก้บอร์ดนี้ก่อน** แล้วค่อย code
5. รายละเอียด Git: `docs/standards/Development & Git/GIT_WORKFLOW.md` · กฎรวม: `.cursorrules` · ข้ามค่าย: `AGENTS.md`

**Last synced against codebase & Linear:** 2026-12-07 (`NEX-37`–`NEX-106`)

---

## 🧭 Linear Master Index (`NEX-37`–`NEX-97`)

> **Label Convention บน Linear (Team `Nextra`, Project `Nexworth`):**
> - **Type:** `Feature` · `Bug` · `Improvement`
> - **Version (`singleSelect`):** `v1.0.0` → `v3.5.0` (done/current), `v3.6.0` (next), `v4.0.0` (security architecture)
> - **Module (`multiSelect`):** `module:dashboard`, `module:transactions`, `module:accounts`, `module:goals`, `module:loan-tracker`, `module:auth-security`, `module:team-rbac`, `module:profile-settings`, `module:ai-bot`, `module:admin-ops`, `module:platform`
> - **Feature Area (`multiSelect`):** `feature:net-worth`, `feature:ledger`, `feature:credit-card`, `feature:accounts-assets`, `feature:goals`, `feature:loan-tracking`, `feature:auth-rbac`, `feature:team-invite`, `feature:audit-ops`, `feature:ai-slip`, `feature:line-discord-bot`, `feature:i18n-theme`, `feature:config-flags`, `feature:ci-deploy`

### Historical Releases Migrated from Git & Jira Archive (`v1.0.0`–`v3.3.0`, all `Done ✅`)

| Version | Linear | Legacy Ref / PR | Summary |
|---|---|---|---|
| `v1.0.0` | [NEX-40](https://linear.app/nexstra/issue/NEX-40) | `df466d4` | Core MVP: Bank & Account Management + E2E |
| `v2.0.0` | [NEX-41](https://linear.app/nexstra/issue/NEX-41) | `e453657` | Super Admin, Multi-tenancy Organization & Org-isolated Roles |
| `v2.0.0` | [NEX-42](https://linear.app/nexstra/issue/NEX-42) | `f66b735` | Centralized Auth, IDOR Protection & Rate Limiting |
| `v2.0.0` | [NEX-43](https://linear.app/nexstra/issue/NEX-43) | `bae0c09` | Financial Reconciliation, Account Role Swapping & Cashflow Banner |
| `v2.1.0` | [NEX-44](https://linear.app/nexstra/issue/NEX-44) | `f3c19a4`, `92c7a9e` | Behavior-centric Dashboard Aggregation, Error Boundary & `data-testid` |
| `v2.1.0` | [NEX-45](https://linear.app/nexstra/issue/NEX-45) | `af6f35a`, `1fc3d19` | Persist Transaction `direction` in DB & Automatic Loan Tracker Sync |
| `v2.1.0` | [NEX-46](https://linear.app/nexstra/issue/NEX-46) | `ff12cc9`, `23cf868` | LINE Bot (Rich Menu/Webhook/Reply) & Discord Bot on Cloud |
| `v2.1.0` | [NEX-47](https://linear.app/nexstra/issue/NEX-47) | `85a8697`, `28d8584` | Multi-env Config, iPhone Login Normalization & Password Toggle |
| `v3.0.0` | [NEX-48](https://linear.app/nexstra/issue/NEX-48) | `20fe206` | Monorepo Architecture Migration (`apps/*`, `packages/*`) |
| `v3.0.0` | [NEX-49](https://linear.app/nexstra/issue/NEX-49) | `ac1dfd4` | Upgrade AI Engine to Gemini 3 Fleet |
| `v3.0.0` | [NEX-50](https://linear.app/nexstra/issue/NEX-50) | `NEX-701` | Premium Glassmorphism UI for Dashboard |
| `v3.0.0` | [NEX-51](https://linear.app/nexstra/issue/NEX-51) | `NEX-702` | Portfolio Allocation & Net Worth Trend Charts |
| `v3.0.0` | [NEX-52](https://linear.app/nexstra/issue/NEX-52) | `NEX-714` | Financial Data Integrity & UI Feedback Hardening |
| `v3.0.0` | [NEX-53](https://linear.app/nexstra/issue/NEX-53) | `NEX-901` | Dashboard Summary Aggregator Pattern (Cockpit Handler) |
| `v3.1.0` | [NEX-54](https://linear.app/nexstra/issue/NEX-54) | `abebceb` | RSA Login Encryption, Asset Note Persistence, Bulk Import & Ops Center |
| `v3.2.0` | [NEX-62](https://linear.app/nexstra/issue/NEX-62) | `KAN-48` | Advanced Performance Analytics Dashboard in Ops Center |
| `v3.2.0` | [NEX-63](https://linear.app/nexstra/issue/NEX-63) | `NEX-1801` | AI Latency & Model Usage Telemetry (`SystemLog`) |
| `v3.2.0` | [NEX-64](https://linear.app/nexstra/issue/NEX-64) | `NEX-1802` | Non-Destructive Staging DB Test Suite (`stg_nexworth_db`) |
| `v3.2.0` | [NEX-65](https://linear.app/nexstra/issue/NEX-65) | `SAM1-9` / `SAM1-9-1` | Performance Optimization (DB Indexes, Dynamic Imports, Resource Hints) |
| `v3.2.0` | [NEX-66](https://linear.app/nexstra/issue/NEX-66) | `v3.2.1–v3.2.5` | Tag Cashflow, `targetAmount` GOAL, Cascade Delete, Vercel Analytics, Keep-Alive |
| `v3.3.0` | [NEX-67](https://linear.app/nexstra/issue/NEX-67) | `P1–P5` (PR #4) | Dynamic Config (Preferences, Constants, KPI Benchmarks, FeatureFlags, SystemRoleConfig) |
| `v3.3.0` | [NEX-68](https://linear.app/nexstra/issue/NEX-68) | `P6` (PR #6) | DB-driven Transaction Behavior & Keyword |
| `v3.3.0` | [NEX-69](https://linear.app/nexstra/issue/NEX-69) | PR #7, `51421fe` | `GOAL_SAVING`, Dynamic Classification, 10-Year BE/AD Lookback & NexworthOps Split |
| `v3.3.0` | [NEX-70](https://linear.app/nexstra/issue/NEX-70) | PR #9–#20 | Boot SQL Migrations (`runSchemaMigrations`), Auto-seed `ACCOUNT_TYPES`, `nexworth.cc` |
| `v3.3.0` | [NEX-71](https://linear.app/nexstra/issue/NEX-71) | PR #21–#22 | Loan Tracker Lendings (`LEND_OUT`/`LEND_REPAY`) & Hide Inactive Accounts |
| `v3.3.0` | [NEX-72](https://linear.app/nexstra/issue/NEX-72) | PR #24–#29 | i18n TH/EN (`next-intl` Waves 0–5 across all pages) |
| `v3.3.0` | [NEX-73](https://linear.app/nexstra/issue/NEX-73) | PR #30–#32 | Dark / Light Theme Switching System (Phases 1–2) |
| `v3.4.0` | [NEX-74](https://linear.app/nexstra/issue/NEX-74) | `NEX-BOARD-SYNC-01` | Board Reconciliation & Solo Simplified Git Flow Enforcement |

---

## 🟢 [EPIC] Phase 17: Admin/Ops Theme Decoupling & UI Hardening
- **Linear:** [NEX-55](https://linear.app/nexstra/issue/NEX-55) (`v3.1.0`)
- **Status:** [DONE IN CODE] ✅
- **Priority:** High
- **Description:** Separate Admin/Ops styling from the main user theme to prevent regressions.

---

## 🟣 [EPIC] Phase 18: Stability & UX Polish (v3.2.0)
- **Status:** [PARTIAL] ⚠️ — feature work largely landed; encoding/slip/E2E still need staging proof
- **Priority:** High
- **Description:** Resolve production-blocking UI bugs, stabilize environment, cashflow health, password reset.

### 📘 [STORY] NEX-FEAT-01: Cashflow Health Indicator & Liquidity Settings
- **Linear:** [NEX-58](https://linear.app/nexstra/issue/NEX-58) (`v3.2.0`)
- **Status:** [DONE IN CODE] ✅
- **Evidence:** `CashflowHealthWidget.tsx`, `LiquiditySettingsModal.tsx`, widget tests
- **Sub-Tasks:**
  - [x] Create `CashflowHealthWidget.tsx` for the main dashboard.
  - [x] Implement `LiquiditySettingsModal.tsx` with Min (Danger) and Max (Safe) sliders.
  - [x] Add persistence layer (API/DB) for custom thresholds.
  - [x] Integrate Logic: Danger / Watch / Safe.
  - [x] Integration tests (PATCH + Dashboard sync).
  - [ ] **[NEEDS VERIFY]** Staging UI check with BA screenshot AC (optional QA pass).

### 📘 [STORY] NEX-BUG-01: Unified Account Settings & Profile Overhaul
- **Linear:** [NEX-59](https://linear.app/nexstra/issue/NEX-59) (`v3.2.0`)
- **Status:** [DONE IN CODE] ✅
- **Evidence:** `dashboard/setup/page.tsx` tabs: profile, security, team; password eye toggle on profile
- **Sub-Tasks:**
  - [x] Create setup page shell.
  - [x] Mobile Navigation Drawer & Sidebar stabilization.
  - [x] Profile & LINE UI (Emerald).
  - [x] Security tab + Transparency Logs.
  - [x] Password show/hide toggle (formerly NEX-BUG-08).

### 📘 [STORY] NEX-BUG-03: Data Integrity & Thai Encoding Fix
- **Linear:** [NEX-91](https://linear.app/nexstra/issue/NEX-91) (`v3.6.0`, In Progress)
- **Status:** [DONE IN CODE] ✅ — PR open; verified by real-Postgres UTF-8 integration, Web `uiLabels` unit, and Playwright Headless E2E smoke tests
- **Evidence:** `apps/api/src/server.ts`, `apps/web/src/utils/uiLabels.ts`, 6 `/configs` consumers (`accounts`, `assets`, `liabilities`, `transactions`, `types`, `goals`), `apps/api/src/tests/utf8-encoding.integration.test.ts`, `apps/web/src/tests/uiLabels.test.ts`, `tests/e2e/encoding/thai-encoding-smoke.spec.ts`
- **Sub-Tasks:**
  - [x] Frontend Thai-capable font (`Prompt` + fallbacks) and form font inheritance.
  - [x] Global Fastify `onSend` case-insensitive `application/json; charset=utf-8` enforcement + removed unauthenticated `/api/v1/debug-encoding` (moved boot-ready flag to `/health`).
  - [x] Safe `mergeLabeledOptions` + canonical Thai fallbacks applied across all 6 dynamic `/configs` consumers (`accounts`, `assets`, `liabilities`, `transactions`, `types`, `goals`) + `mergeSidebarLinks` on sidebar.
  - [x] Automated 4-layer verification: real Postgres `utf8-encoding.integration.test.ts`, Web `uiLabels.test.ts`, and Headless Playwright `thai-encoding-smoke.spec.ts`.

### 📘 [STORY] NEX-BUG-04: AI Slip Scanning Enhancement
- **Linear:** [NEX-92](https://linear.app/nexstra/issue/NEX-92) (`v3.6.0`, In Progress)
- **Status:** [DONE IN CODE] ✅ — PR open; verified across API unit/integration, Web `TransactionsAIScanner.test.tsx`, and Headless Playwright E2E
- **Description:** Primary web path uses **local OCR (`ocrScanner.ts`) + QR (`qrScanner.ts`) + `/ai/verify-slip`**. Fixed `verification.service.ts` `receiverName`, `/verify-slip` input validation, `handleScanSlip` OCR fallback/date guard/active matching, and header button `openAddModal` + `canCreate` guard.
- **Evidence:** `apps/api/src/services/verification.service.ts`, `apps/api/src/routes/ai.routes.ts`, `apps/web/src/app/dashboard/transactions/page.tsx`, `apps/api/src/tests/ai_api.test.ts`, `apps/api/src/tests/verify-slip.integration.test.ts`, `apps/web/src/tests/TransactionsAIScanner.test.tsx`, `tests/e2e/transactions/transactions-ai-scanner.spec.ts`
- **Sub-Tasks:**
  - [x] Transaction Modal + scanner entry points (`openAddModal` + `canCreate` RBAC guard).
  - [x] Server logging for AI extraction failures + `/ai/verify-slip` 400 validation & `receiverName` fix.
  - [x] Optional-field UUID / `fromAccountId` / active account & category matching + OCR fallback without false failure/success toasts.
  - [x] Updated & expanded `TransactionsAIScanner.test.tsx` (with `NextIntlClientProvider`, OCR+QR, fallback & error cases) and wired into CI.
  - [x] Headless Playwright E2E (`transactions-ai-scanner.spec.ts`): OCR+QR → live `/ai/verify-slip` → autofill amount/date/Thai description without false failure toast → Postgres persistence.

### 📘 [STORY] NEX-FEAT-02: Secure Password Reset Flow (v3.2.0)
- **Linear:** [NEX-60](https://linear.app/nexstra/issue/NEX-60) (`v3.2.0`)
- **Status:** [DONE IN CODE] ✅
- **Evidence:** `PasswordReset` model; auth handlers; `reset-password` page; `password_reset.test.ts`

### 📘 [STORY] NEX-BUG-02 / NEX-BUG-06 (legacy polish & auth query token)
- **Linear:** [NEX-61](https://linear.app/nexstra/issue/NEX-61) (`v3.2.0`)
- **Status:** [DONE IN CODE] ✅ (keep for history; do not reopen unless regression)

---

## 🔵 [EPIC] Phase 19: Team Management & Role-Based Access Control (RBAC)
- **Status:** [PARTIAL] ⚠️ — **core invite stack already exists; do NOT recreate models/routes**
- **Priority:** High
- **Description:** Harden/complete member invitation & roles for Org owners (gap-close, not greenfield).

### 📘 [STORY] NEX-FEAT-03: Member Invitation & Role Assignment
- **Linear:** [NEX-93](https://linear.app/nexstra/issue/NEX-93) (`v3.6.0`, In Progress)
- **Status:** [DONE IN CODE] ✅ — PR open; verified across real-Postgres HTTP integration, Web `TeamManagement.test.tsx`, and Headless Playwright E2E
- **Evidence:** `apps/api/src/controllers/invitation.controller.ts`, `apps/api/src/services/invitation.service.ts`, `apps/api/src/services/mailer.service.ts`, `apps/web/src/app/dashboard/team/page.tsx`, `apps/web/src/app/invite/accept/page.tsx`, `apps/api/src/tests/invitation_integration.test.ts`, `apps/web/src/tests/TeamManagement.test.tsx`, `tests/e2e/team/team-invitation.spec.ts`
- **Sub-Tasks:**
  - [x] **Audit AC:** Supports dynamic active Org roles (`Admin`, `Owner`, `Editor`, `Viewer`, etc.), 7-day expiry (`EXPIRED`), case-insensitive email, exact BA Thai revoke error, and duplicate/member checks.
  - [x] **RBAC & Security:** Fixed JWT `sub`/`role` claim mismatch, enforced Org Admin/Owner RBAC on `/invitations` & `GET /users`, blocked cross-tenant/inactive/Super Admin role IDOR, excluded raw `token` from `GET /invitations`, and minted fresh JWT+Session on accept.
  - [x] **Mailer:** Sends real SMTP email when configured; gracefully falls back (`emailSent: false` + copyable invite link) when SMTP is unconfigured without 500 errors or orphan DB rows.
  - [x] **UI polish / i18n / `data-testid`:** Restored Team Invite form (replacing Coming Soon), added copy-link banner, non-Admin safe view, `/invite/accept` `checkAuth()` + session refresh, TH/EN i18n, and full `data-testid` coverage.
  - [x] **4-Layer Verification:** Real-Postgres HTTP `invitation_integration.test.ts`, Web `TeamManagement.test.tsx`, and Headless Playwright `team-invitation.spec.ts` wired into CI.

---

## 🟡 [EPIC] Phase 20: Security Hardening & Data Privacy
- **Status:** [PLANNED] 📅 (mostly net-new vs current token-in-storage model)
- **Priority:** High

### 📘 [STORY] NEX-FEAT-04: Transition to HttpOnly & Secure Cookies for JWT
- **Linear:** [NEX-96](https://linear.app/nexstra/issue/NEX-96) (`v4.0.0`, Backlog)
- **Status:** [PLANNED] 📅
- **Note:** App currently uses `localStorage` / `sessionStorage` token + Axios `Authorization` header. This is real greenfield relative to current auth client.
- **Sub-Tasks:**
  - [ ] Backend: `@fastify/cookie` + HttpOnly Secure SameSite cookie for JWT.
  - [ ] Frontend: `credentials: 'include'`; stop persisting JWT in localStorage (migration plan).
  - [ ] Impersonation / View-As session must keep working with cookie model.
  - [ ] Staging tests for cookie transport + XSS token-not-readable checks.

### 📘 [STORY] NEX-FEAT-05: AES-256-GCM Data Encryption at Rest
- **Linear:** [NEX-97](https://linear.app/nexstra/issue/NEX-97) (`v4.0.0`, Backlog)
- **Status:** [PLANNED] 📅
- **Caution:** High risk to reporting/query/sort. Requires SA design before coding. Do not encrypt ad-hoc in random controllers.
- **Sub-Tasks:**
  - [ ] SA doc: which fields (accountNumber? notes? balances?) and migration strategy.
  - [ ] Shared crypto utility AES-256-GCM.
  - [ ] Schema + backfill plan on staging only first.
  - [ ] Tests: encrypt write / decrypt read; prove reports still work.

---

## 📜 [EPIC] Phase 21: Governance & Audit (KAN-97)
- **Status:** [PARTIAL] ⚠️ — **AuditLog middleware already exists**
- **Priority:** High

### 📘 [STORY] NEX-FEAT-06: Institutional Audit Logging System (KAN-98)
- **Linear:** [NEX-56](https://linear.app/nexstra/issue/NEX-56) (`v3.1.0`)
- **Status:** [DONE IN CODE] ✅ (base)
- **Evidence:** `AuditLog` model; `prisma.$use` mutation hook in `apps/api/src/lib/prisma.ts`; `audit_log.test.ts`
- **Remaining (optional harden):**
  - [ ] Document covered models vs skipped (`Session`, `ImpersonationLog`, batch Many ops).
  - [ ] Ops UI explorer completeness vs BA AC (if gaps).

### 📘 [STORY] NEX-SEC-01: Sensitive Data Masking (PII Masking) in Audit Logs (KAN-103)
- **Linear:** [NEX-94](https://linear.app/nexstra/issue/NEX-94) (`v3.6.0`, In Progress)
- **Status:** [DONE IN CODE] ✅ — PR open; verified by unit & real-Postgres CI integration tests
- **Evidence:** `apps/api/src/utils/maskSensitiveData.ts`, `apps/api/src/lib/prisma.ts`, `apps/api/src/controllers/auth.controller.ts`, `apps/api/src/tests/mask_sensitive_data.test.ts`, `apps/api/src/tests/audit-masking.integration.test.ts`
- **Sub-Tasks:**
  - [x] Utility: recursive `maskSensitiveData` (password hashes, tokens, secrets, pairingCode, email, accountNumber, lineUserId, phoneNumber — immutable deep-clone, circular/BigInt/Date safe).
  - [x] Integrate into Prisma audit middleware (`prisma.ts`) & mask `entityId` email on `PASSWORD_RESET` (`auth.controller.ts`).
  - [x] Real Postgres CI integration test (`audit-masking.integration.test.ts`): zero raw credentials/PII in `AuditLog` blobs while Prisma return objects stay unmutated.

---

## 🛠️ [EPIC] Phase 22: Operations & Support Tools (KAN-108)
- **Status:** [PARTIAL] ⚠️ — **impersonation core exists**
- **Priority:** High

### 📘 [STORY] NEX-FEAT-07: Admin Impersonation Mode (View-As) (KAN-109)
- **Linear:** [NEX-57](https://linear.app/nexstra/issue/NEX-57) (`v3.1.0`)
- **Status:** [DONE IN CODE] ✅ (base)
- **Evidence:** `ImpersonationLog`; `impersonation.middleware` (read-only); Axios blocks mutations when `is_impersonated`; `DashboardShell` View-As banner; ISP tests
- **Remaining Sub-Tasks (gaps only):**
  - [ ] Confirm Ops Center “View-As” entry button covers all BA AC.
  - [ ] **[NEEDS VERIFY]** Staging: start/stop View-As, mutations blocked, audit/security logs visible.

### 📘 [STORY] NEX-FEAT-08: Balance Reconciliation & Data Sanitizer (Fix-it Tool)
- **Linear:** [NEX-95](https://linear.app/nexstra/issue/NEX-95) (`v3.6.0`, In Progress)
- **Status:** [DONE IN CODE] ✅ — PR open; verified across API unit, real-Postgres integration, Web `ReconcileModal.test.tsx`, and Headless Playwright E2E
- **Evidence:** `apps/api/src/services/reconciliation.service.ts`, `apps/api/src/controllers/reconciliation.controller.ts`, `apps/api/src/routes/account.routes.ts`, `apps/api/src/scripts/audit-account-balances.ts`, `apps/web/src/components/accounts/ReconcileModal.tsx`, `apps/web/src/app/dashboard/accounts/page.tsx`, `apps/api/src/tests/reconciliation.test.ts`, `apps/api/src/tests/reconciliation.integration.test.ts`, `apps/web/src/tests/ReconcileModal.test.tsx`, `tests/e2e/accounts/reconciliation-sanitizer.spec.ts`
- **Sub-Tasks:**
  - [x] Shared canonical `reconciliation.service.ts` using `getAssetMultiplier()` for BOTH Asset & Liability accounts + anomaly date detection (`1900–2100`, Thai BE `-543` & `createdAt` fallback) + duplicate non-transfer warnings.
  - [x] Admin/Owner API `GET /api/v1/accounts/reconcile` (dry-run) & `POST /api/v1/accounts/reconcile` (atomic `$transaction` balance + `GoalAllocation` sync, date sanitizer, mandatory `reason` + masked `AuditLog`) + upgraded CLI `audit-account-balances.ts`.
  - [x] Web `ReconcileModal` on `/dashboard/accounts` with dry-run summary, mismatch/anomaly tables, mandatory reason input, TH/EN i18n, and `data-testid` coverage.
  - [x] 4-layer CI tests (API Unit + Real Postgres Integration + Web Unit + Headless Playwright E2E).

---

## 🟠 [EPIC] Phase 23: Credit Card Debt Transactions
- **Status:** [DONE IN CODE] ✅
- **Priority:** High
- **Description:** Credit card charge/payment as first-class transactions.

### 📘 [STORY] NEX-FEAT-09: รูดบัตร & ชำระหนี้บัตรเครดิต ผ่านหน้าประวัติธุรกรรม
- **Linear:** [NEX-75](https://linear.app/nexstra/issue/NEX-75) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Evidence:** `LIABILITY_PAYMENT` behavior; system category; transfer override; backfill script; tests in `p6_transaction_behavior.test.ts`

### 🐛 [STORY] NEX-BUG-11: "ชำระหนี้" (DEBT) increases debt instead of decreasing
- **Linear:** [NEX-76](https://linear.app/nexstra/issue/NEX-76) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Evidence:** `getAssetMultiplier` special-case for `DEBT` + liability; unit tests

### 📘 [STORY] NEX-FEAT-14: Group + sort the category dropdown on Transactions page
- **Linear:** [NEX-77](https://linear.app/nexstra/issue/NEX-77) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Evidence:** `<optgroup>` grouping by `TransactionType`, Thai-locale alphabetical sort, in `transactions/page.tsx`

---

## 🔵 [EPIC] Phase 24: Ledger Integrity Foundation
- **Status:** [DONE IN CODE] ✅ — all 3 stories done on `feature/NEX-BUG-12-ledger-integrity`, staging migrated + verified, not yet merged to `main`
- **Priority:** Critical
- **Description:** Close gaps found comparing Nexworth against standard accounting/banking principles — inconsistent sign conventions and manual balance edits that bypass the transaction ledger entirely. Prerequisite before extending the system with new use cases/behaviors (see Phase 25+ backlog discussion, not yet ticketed).

### 🐛 [STORY] NEX-BUG-12: Liability.amount sign convention conflict
- **Linear:** [NEX-78](https://linear.app/nexstra/issue/NEX-78) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Evidence:** `financial-record.controller.ts` now stores `Math.abs(amount)` for liabilities (was `-Math.abs`); `financial-record.controller.test.ts` (4 tests, mocked prisma)
- **Note:** Checked staging for pre-existing `amount < 0` rows before fixing — found only 1 (mock `บัตรเครดิต UOB`, self-caused by the NEX-BUG-11 correction, not this bug) — no other data affected.

### 📘 [STORY] NEX-FEAT-11: Move assetMultiplier/liabMultiplier to DB (finish P6 migration)
- **Linear:** [NEX-79](https://linear.app/nexstra/issue/NEX-79) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Description:** `defaultDirection`/`isExpenseLike`/`cashflowBucket` are already DB-driven per `TransactionType`; the two multipliers are still hardcoded in the `BEHAVIOR_METADATA` TS constant. Finish the migration so new behaviors are a data change, not a code change.
- **Sub-Tasks:**
  - [x] Add `assetMultiplier`/`liabMultiplier` columns to `TransactionType` (schema).
  - [x] `getAssetMultiplier()`: accept DB values, prefer them over the constant fallback (same dual-path pattern as `getDirection`/`getCashflowBucket`).
  - [x] Update `adjustAccountBalance` call site to pass DB values through.
  - [x] Backfill script for existing `TransactionType` rows — ran on staging, 136 rows backfilled, verified DEBT's fixed `liabMultiplier=-1` carried through correctly.
  - [x] Seed new orgs with both columns.
  - [x] Unit tests (5 new tests).

### 📘 [STORY] NEX-FEAT-12: Route manual balance edits through the Transaction ledger
- **Linear:** [NEX-80](https://linear.app/nexstra/issue/NEX-80) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Description:** Liabilities/Assets page balance edits currently upsert `Liability.amount`/`Asset.amount` directly, bypassing the transaction ledger — the root cause that made NEX-BUG-12 possible. Post a real `BALANCE_ADJUSTMENT` transaction instead, reusing `adjustAccountBalance`.
- **Sub-Tasks:**
  - [x] Add `BALANCE_ADJUSTMENT` to `TransactionBehavior` enum + metadata.
  - [x] Seed "ปรับยอดเปิดบัญชี" system type/category for new + existing orgs.
  - [x] Rework `createFinancialRecordHandler`/`updateFinancialRecordHandler` to compute delta and post a Transaction instead of raw upsert.
  - [x] Verify response contract unchanged (frontend untouched).
  - [x] Test coverage (7 new + 3 fixed existing tests) + manual E2E on staging (verified against the real UOB mock account — delta, Transaction row, and resulting balance all correct).

### 🐛 [STORY] NEX-BUG-13: Net Worth / dashboard totals count inactive accounts
- **Linear:** [NEX-81](https://linear.app/nexstra/issue/NEX-81) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅ — merged in `main`
- **Evidence:** `isActive: true` added to the account query in `calculateFinancialStats`; verified live on staging (toggled a real account, confirmed totals moved by exactly its balance and restored correctly)

### 📘 [STORY] NEX-FEAT-15: Filter inactive accounts out of account-picker dropdowns
- **Linear:** [NEX-82](https://linear.app/nexstra/issue/NEX-82) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Description:** Follow-up to NEX-BUG-13 — 7 account `<select>`s across 6 pages let users pick an inactive account for new/edited records. Filtered them out everywhere, using `accounts.filter(a => a.isActive || a.id === <currentFormValue>)` so editing a record that already references a since-deactivated account never silently blanks the field.
- **Sub-Tasks:**
  - [x] `DashboardCockpit.tsx` (2 selects), `transactions/page.tsx` (extended `groupedAccountOptions`), `goals/page.tsx`, `assets/page.tsx`, `liabilities/page.tsx`, `loan-tracker/page.tsx` (2 selects).
  - [x] `tsc --noEmit` clean (also had to widen `DashboardCockpit.tsx`'s local `accounts` state type to include `isActive`).
  - [ ] **[NEEDS VERIFY]** Not click-tested live in a browser (would need authenticated sessions across 6 pages) — logic verified by type-check + code review only.

---

## 🟣 [EPIC] Phase 25: Transaction Type Taxonomy Cleanup
- **Status:** [DONE IN CODE] ✅
- **Priority:** High
- **Description:** Align user-facing types with financial rules — ออม ≠ ลงทุน; GOAL account ≠ GOAL_SAVING behavior.

### 📘 [STORY] NEX-FEAT-13: Split ออม/ลงทุน → ออม (SAVING) + ลงทุน (INVESTMENT)
- **Linear:** [NEX-83](https://linear.app/nexstra/issue/NEX-83) (`v3.4.0`)
- **Status:** [DONE IN CODE] ✅
- **Sub-Tasks:**
  - [x] Seed new orgs with `ออม` + `ลงทุน` (API + bot + seed-master).
  - [x] Remap categories (saving / investment / goal-park / expense reclass).
  - [x] Backfill script covering org-scoped **and** global `organizationId=null` leftovers.
  - [x] Unit tests (`saving_investment_split.test.ts` 5/5).
  - [x] Ran on `stg_nexworth_db` — legacy `ออม/ลงทุน` active count = 0.

---

## 🟢 [EPIC] Phase 26: Goals Experience Consistency
- **Status:** [PLANNED] 📅
- **Priority:** Medium
- **Description:** The formal `Goal` model (created via the Goals page "+" button) and `GOAL`/`GOAL_SAVING`-type Accounts (created via the Accounts page) are two parallel ways users end up tracking a savings goal. The Dashboard cockpit widget already has a fallback that synthesizes goal cards from GOAL-type accounts when no formal `Goal` rows exist — the Goals page itself does not, so a user who only ever created GOAL-type accounts sees their goals on the Dashboard but an empty list on the dedicated Goals page.

### 🐛 [STORY] NEX-BUG-14: Goals page doesn't show GOAL/GOAL_SAVING-type accounts as goals
- **Linear:** [NEX-84](https://linear.app/nexstra/issue/NEX-84) (`v3.4.0`)
- **Status:** [COMPLETED] ✅
- **Evidence:** Confirmed on `stg_nexworth_db` for user `neranchara.ksr@gmail.com` (org "bigboss") — 0 rows in `Goal` table, but 4 active `GOAL`-type accounts ("Cloud Pocket ทำบุญ", "Cloud Pocket ค่าใช้จ่ายรถ", "Cloud Pocket เที่ยว", "ออมสิน บัญชีเงินซื้อรถ") with `targetAmount` set — these show on the Dashboard "Financial Goals" widget (via its fallback in `calculateFinancialStats`) but not on `/dashboard/goals`.
- **Sub-Tasks:**
  - [x] `listGoalsHandler` (`apps/api/src/controllers/goal.controller.ts`): when the org has no real `Goal` rows, synthesize read-only goal entries from `GOAL`/`GOAL_SAVING`-type accounts (same pattern as `dashboard.controller.ts`'s fallback), flagged `isVirtual: true`.
  - [x] `getGoalsSummaryHandler`: same fallback for the summary totals (`totalGoalsValue`/`totalCollected`/`goalCount`).
  - [x] Frontend `goals/page.tsx`: hide edit/delete controls on `isVirtual` entries (there's no `Goal` row to update/delete via `PUT/DELETE /goals/:id`).
  - [x] Unit tests for the new fallback paths (4 new tests, `src/tests/controllers/goal.controller.test.ts`).
  - [ ] **[NEEDS VERIFY]** staging: confirm the 4 real accounts above now render on the Goals page (not click-tested live — no login credentials in this session; verified against real DB row values via unit tests instead).

### 🐛 [STORY] NEX-BUG-15: Desktop sidebar hides "เป้าหมาย" (Goals); mobile bottom nav shows it unconditionally
- **Linear:** [NEX-85](https://linear.app/nexstra/issue/NEX-85) (`v3.4.0`)
- **Status:** [COMPLETED] ✅
- **Root cause:** `'goals'` was never added to the RBAC resource list (`organization.service.ts`'s `resources` array, `seed-master-db.ts`'s `ALL_RESOURCES`) — no role in any org has a `Permission` row for it, so `hasPermission('goals')` is false for everyone except system admins. Desktop `Sidebar.tsx` filters `MAIN_NAV_LINKS` through `hasPermission()` and drops Goals; `MobileBottomNav.tsx` hardcodes its own list with no permission check at all, so it shows Goals regardless — hence the two navs visibly disagree.
- **Sub-Tasks:**
  - [x] Add `'goals'` to `resources` in `organization.service.ts` and `ALL_RESOURCES` in `seed-master-db.ts`.
  - [x] Backfill script: upsert a `'goals'` Permission row for every existing Role (full CRUD for `Admin`, view-only for everyone else) — ran against staging, 54 roles updated.
  - [x] `MobileBottomNav.tsx`: gate its Goals tab on `hasPermission('goals')` too.
  - [x] 3 unit tests for the nav permission gate.
  - [x] **[VERIFIED]** staging: confirmed directly in the DB that `neranchara.ksr@gmail.com`'s Admin role now has full `goals` permission.
  - [x] **[VERIFIED]** production: backfill run against the live production DB by the user — "Found 13 roles across all orgs" / "13 Permission rows upserted".

---

## 🔴 [EPIC] Hotfix: Production Deploy Blockers
- **Status:** [COMPLETED] ✅
- **Priority:** Critical

### 🐛 [STORY] NEX-98: Fix transaction update/delete race condition, FROM/TO leg swap, LIABILITY_PAYMENT edit, BALANCE_ADJUSTMENT sign, cross-month edit & Dashboard inactive accounts
- **Linear:** [NEX-98](https://linear.app/nexstra/issue/NEX-98) (`v3.5.0`, PR pending)
- **Status:** [COMPLETED] ✅ (pending PR merge & Render deploy)
- **Sub-Tasks:**
  - [x] `transaction.controller.ts`: `SELECT ... FOR UPDATE` row lock + read `existing`/`linked` inside `$transaction` in `updateTransactionHandler()` & `deleteTransactionHandler()`; trust `existing.direction` (no leg swap); preserve `LIABILITY_PAYMENT` on edit; fix Transfer↔Single direction/category; attach `linkedTransaction` summary in `listTransactionsHandler()`.
  - [x] `financial-record.controller.ts`: encode `delta` sign via `direction` (`FROM`/`TO`) in `postBalanceAdjustmentAndGetRecord()`.
  - [x] `dashboard.controller.ts`: add `isActive: true` filter in `calculateFinancialStats()` (`NEX-BUG-13`).
  - [x] `transactions/page.tsx`: add synchronous `useRef` + `isSubmitting`/`deletingId` double-submit guards; fix `openEditModal()` to trust `tx.direction` and `tx.linkedTransaction`.
  - [x] Add API & Web unit tests and verify typecheck + build.

### 🐛 [STORY] NEX-39: `PUT /transactions/:id` (`updateTransactionHandler`) self-deadlocks and exhausts Prisma connection pool
- **Linear:** [NEX-39](https://linear.app/nexstra/issue/NEX-39) (`v3.5.0`, PR #47 merged, CI green)
- **Status:** [COMPLETED] ✅ (pending Render deploy verification)
- **Evidence:** Editing a transaction (`PUT /api/v1/transactions/:id`) hung connections until `/health` reported `Timed out fetching a new connection from the connection pool (Current connection pool timeout: 10, connection limit: 9)` and all subsequent API calls returned `401 Unauthorized` after 10s.
- **Root cause:** Inside `prisma.$transaction(async (tx) => ...)` in `updateTransactionHandler()`, `tx.transaction.update` locks row `id`, then 12 subsequent calls (lines 699–783, including `prisma.transaction.create`/`update`/`delete`) used root `prisma` instead of `tx`, creating an indefinite self-deadlock that permanently consumed pool connections; `auth.middleware.ts` caught DB pool timeouts as `401 Unauthorized`.
- **Sub-Tasks:**
  - [x] `apps/api/src/controllers/transaction.controller.ts`: replace all 12 `prisma.*` calls inside `updateTransactionHandler()`'s `$transaction` callback with `tx.*` (and guard `wasTransfer = !!linked`).
  - [x] `apps/api/src/middlewares/auth.middleware.ts`: return `503 Service Unavailable` when DB session lookup fails instead of masking DB errors as `401 Unauthorized`.
  - [x] Add unit tests for `updateTransactionHandler()` (confirming root `prisma` is never called inside `$transaction`) and `authenticate()` (401 vs 503), and verify `tsc --noEmit`, `build:api`, tests, and CI.
  - [ ] **[NEEDS VERIFY]** after deploy: edit a transaction on production (`PUT /transactions/:id`) cleanly without hanging or exhausting pool connections.

### 🛠️ [STORY] NEX-38: Set up GitHub Actions CI workflow (build, typecheck, unit & Postgres integration tests)
- **Linear:** [NEX-38](https://linear.app/nexstra/issue/NEX-38) (`v3.5.0`, Done)
- **Status:** [COMPLETED] ✅ (confirmed green on PR #46 & PR #47)
- **Sub-Tasks:**
  - [x] Add `.github/workflows/ci.yml` triggered on PR to `main` and push to `main` (2 jobs: `api` with Postgres 16 service + `web`).
  - [x] Verify `npm run build:api`, `tsc --noEmit` (API & Web), API unit tests (122/122), and Web unit tests (30/30) locally.
  - [x] Confirm green GitHub Actions CI check on PR #46 and PR #47.

### 🐛 [STORY] NEX-37 (legacy NEX-BUG-19): Credit card payment (`LIABILITY_PAYMENT`) and balance adjustment (`BALANCE_ADJUSTMENT`) fail with 500 Internal Server Error on production
- **Linear:** [NEX-37](https://linear.app/nexstra/issue/NEX-37) (`v3.5.0`, PR #46 merged & live on Render)
- **Status:** [COMPLETED] ✅ (deployed live; pending final payment confirm after UOB sign flip)
- **Evidence:** Recording a transfer into a `LIABILITY` account (`ชำระหนี้`, `กสิกร Cashflow` → `💳 บัตรเครดิต UOB`, `10,000`) fails with `POST /api/v1/transactions` → `500 Internal Server Error`.
- **Root cause:**
  1. `NEX-FEAT-09` (`LIABILITY_PAYMENT`) and `NEX-FEAT-12` (`BALANCE_ADJUSTMENT`) added those values to `enum TransactionBehavior` in `schema.prisma` and ran `prisma db push` on **staging only** — neither `ALTER TYPE "TransactionBehavior" ADD VALUE IF NOT EXISTS` line was mirrored into `runSchemaMigrations()` in `apps/api/src/server.ts`, which production relies on at boot (same gap as `NEX-BUG-17`).
  2. `getSystemCategory()` in `apps/api/src/controllers/transaction.controller.ts` only looks up an existing `TransactionType` by `behavior` and never auto-creates one when missing (unlike `loan.controller.ts`'s `getCategory()`). On production, where the one-off backfill scripts were never run (and still used `lib/prisma.ts`, ignoring `DATABASE_URL` overrides per `NEX-BUG-18`), `getSystemCategory()` returns `null`, causing `createTransactionHandler` (`LIABILITY_PAYMENT`) and `postBalanceAdjustmentAndGetRecord` (`BALANCE_ADJUSTMENT`) to throw `500 Internal Server Error`.
- **Sub-Tasks:**
  - [x] `apps/api/src/server.ts`: add `ALTER TYPE "TransactionBehavior" ADD VALUE IF NOT EXISTS 'LIABILITY_PAYMENT'` and `'BALANCE_ADJUSTMENT'` to `runSchemaMigrations()`.
  - [x] `apps/api/src/controllers/transaction.controller.ts`: update `getSystemCategory()` to auto-create the missing org-scoped `TransactionType` (using `BEHAVIOR_METADATA` + canonical names with collision guard) before creating the system category, avoiding `null` crashes and cross-org type sharing.
  - [x] Add unit tests covering `getSystemCategory()` auto-heal (missing type + category for `LIABILITY_PAYMENT` / `BALANCE_ADJUSTMENT`, name collision, existing type/category reuse) and verify against staging/test suite + `tsc --noEmit`.
  - [ ] **[NEEDS VERIFY]** after deploy: record credit card payment (`กสิกร Cashflow` → `💳 บัตรเครดิต UOB`) on production and confirm `201 Created` + accurate balance update.

### 🐛 [STORY] NEX-BUG-18: One-off scripts silently ignore `DATABASE_URL` shell overrides
- **Linear:** [NEX-90](https://linear.app/nexstra/issue/NEX-90) (`v3.4.0`)
- **Status:** [COMPLETED] ✅
- **Evidence:** A diagnostic script run with `$env:DATABASE_URL="<production neon URL>" npx tsx src/scripts/...` produced output identical to a local staging run. Added a connection self-check and confirmed it: connects to local `stg_nexworth_db` regardless of the shell's `DATABASE_URL`.
- **Root cause:** Scripts importing the shared `lib/prisma.ts` client get a `PrismaClient` with no `datasources` override — Prisma's generated client auto-loads `packages/database/.env` (hardcoded to local staging), which wins over the shell's exported `DATABASE_URL`. **This means NEX-BUG-15's earlier "production" backfill (reported "13 roles") almost certainly never reached real production** — it was local staging at an earlier point in this session. The live Render-deployed API itself is unaffected (`config/index.ts` skips local dotenv loading when `RENDER` is set).
- **Sub-Tasks:**
  - [x] New `apps/api/src/lib/prisma-script.ts` — explicit `datasources: { db: { url: process.env.DATABASE_URL } }` override + `logConnectedDatabase()` self-check (prints the DB name only, never credentials), exits clearly if `DATABASE_URL` isn't set.
  - [x] `backfill-goals-permission.ts` switched to the new helper.
  - [x] New `audit-account-balances.ts` (parameterized by email + optional account type) — reconciles stored `Asset.amount` against a fresh sum of transaction history, flags likely duplicates.
  - [x] `tsc --noEmit` clean; verified the override actually works by pointing at a different local DB and seeing the self-check output change.
  - [x] **[VERIFIED]** Re-ran `backfill-goals-permission.ts` against real production (`neondb`) from a standalone PowerShell window — `Found 13 roles across all orgs` / `13 Permission rows upserted`. Root cause of the repeated false negatives: running the same commands in an **IDE-integrated terminal (Cursor)** silently re-pointed `DATABASE_URL` at local staging regardless of the manual `$env:` override — a standalone OS terminal does not have this problem.
  - [ ] Not done (out of scope): re-verify whether any *other* historical backfill script's claimed staging/production run was similarly actually a no-op against the wrong DB.

### 🐛 [STORY] NEX-BUG-17: Production `TransactionType` table missing `assetMultiplier`/`liabMultiplier` — every transaction/dashboard/loan query crashed
- **Linear:** [NEX-89](https://linear.app/nexstra/issue/NEX-89) (`v3.4.0`)
- **Status:** [COMPLETED] ✅ (live on Render)
- **Evidence:** Once NEX-BUG-16 got the API actually deploying, Render logs showed `PrismaClientKnownRequestError P2022`: `The column 'TransactionType.assetMultiplier' does not exist in the current database` — every query touching `TransactionType` (Dashboard, Transactions, Loan Tracker) crashed, which looked like "all data gone" but wasn't.
- **Root cause:** NEX-FEAT-11 added these columns to `schema.prisma` and backfilled them on **staging only** (`prisma db push`, one-off script) — the corresponding `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` lines were never added to the hand-rolled `runSchemaMigrations()` boot function in `server.ts` that production actually relies on for schema sync (this repo has no `prisma migrate` history).
- **Sub-Tasks:**
  - [x] `server.ts`: add the two missing `ADD COLUMN IF NOT EXISTS` lines for `TransactionType.assetMultiplier`/`liabMultiplier` (nullable `Int?`, purely additive).
  - [x] Confirmed `getAssetMultiplier()` already falls back safely to the hardcoded `BEHAVIOR_METADATA` constant when the DB value is `null` — production rows will be `NULL` (no backfill run there) but financial math is unaffected, identical to pre-NEX-FEAT-11 behavior.
  - [x] `tsc --noEmit` clean.
  - [ ] **[NEEDS VERIFY]** after deploy: Dashboard/Transactions/Loan Tracker show real data again on production.
  - [ ] Optional, non-blocking follow-up: run the NEX-FEAT-11 backfill script against production so the columns get real per-row values instead of relying on the fallback indefinitely.

### 🐛 [STORY] NEX-BUG-16: `apps/api` Render build fails — tsconfig `moduleResolution` removed in TypeScript 6.x
- **Linear:** [NEX-88](https://linear.app/nexstra/issue/NEX-88) (`v3.4.0`)
- **Status:** [COMPLETED] ✅ — attempt 2 confirmed live on Render
- **Evidence:** Render deploy of the NEX-BUG-15 merge (`24e0eac`) failed: `error TS5108: Option 'moduleResolution=node10' has been removed`.
- **Sub-Tasks:**
  - [x] Attempt 1 (PR #38, merged): `ignoreDeprecations` `"5.0"` → `"6.0"` — verified locally (`tsc`, `build:api`), **but Render redeploy still failed with the identical error.**
  - [x] Attempt 2 (PR #39, merged): drop `moduleResolution: "node"` + `ignoreDeprecations` entirely, use `moduleResolution: "bundler"` (paired with the existing `module: "CommonJS"`). Verified locally: `tsc --noEmit`, `npm run build:api`, and the controller test suite all clean.
  - [x] **[VERIFIED]** Render deploy succeeded — "Build successful", service Live, schema migrations applied, `ACCOUNT_TYPES` seeded, server listening, health checks 200.
  - [ ] Re-verify NEX-BUG-14/NEX-FEAT-16/NEX-BUG-15 are actually visible/working now that the API is live on the correct code.

---

## 🟢 [EPIC] Phase 27: Transactions Page UX — Filtered Summary
- **Status:** [PLANNED] 📅
- **Priority:** Low
- **Description:** User-requested enhancement — show a totals summary (income/expense/net) for whatever subset of transactions the current filters (month/year/search/type/category/account) resolve to, instead of only the raw list.

### 📘 [STORY] NEX-FEAT-16: Show income/expense/net summary for the active transaction filter
- **Linear:** [NEX-86](https://linear.app/nexstra/issue/NEX-86) (`v3.4.0`)
- **Status:** [COMPLETED] ✅
- **Sub-Tasks:**
  - [x] Compute totals from `sortedTransactions` (the already-filtered list) in `apps/web/src/app/dashboard/transactions/page.tsx`.
  - [x] Render a small summary row (count, total income, total expense, net) above the transactions table.
  - [x] i18n keys in `th.json`/`en.json` under `transactions.summary`.
  - [x] `tsc --noEmit` clean.
  - [x] 2 unit tests (`TransactionsFilteredSummary.test.tsx`).

### 📘 [STORY] NEX-FEAT-17: Show isPersonal per account on the Accounts page
- **Linear:** [NEX-87](https://linear.app/nexstra/issue/NEX-87) (`v3.4.0`)
- **Status:** [COMPLETED] ✅
- **Description:** `isPersonal` directly controls whether an account counts toward the Dashboard's Net Worth/Total Assets (`calculateFinancialStats`: `acc.isPersonal || isInvestment`) — only the top summary stat showed a count, not which accounts were actually marked personal.
- **Sub-Tasks:**
  - [x] Table view: new "ส่วนตัว" (Personal) column with a badge, sortable.
  - [x] Grid view: same badge shown inline when `isPersonal` is true.
  - [x] `tsc --noEmit` clean.

---

## 📅 Roadmap Summary (agent-facing — synced with Linear 2026-12-06)

### Done in code (do not rebuild — `NEX-38`, `NEX-40`–`NEX-90`)
- `v1.0.0`–`v3.3.0`: `NEX-40`–`NEX-73` (Core MVP, Multi-tenant, Auth/IDOR, Bots, Monorepo, Gemini 3, RSA/Ops, Cashflow Health, Settings, Password Reset, Telemetry/Perf, Dynamic Config P1–P6, GOAL_SAVING, Lendings, i18n TH/EN, Dark/Light Theme)
- `v3.4.0`: `NEX-74`–`NEX-90` (Credit Card `LIABILITY_PAYMENT`/DEBT, Ledger Integrity, `SAVING`/`INVESTMENT` split, Goals Virtual/RBAC, Transactions summary, Accounts `isPersonal`, Prod Deploy fixes)
- `v3.5.0`: `NEX-37` (merged & live), `NEX-38` (CI Done), `NEX-39` (merged PR #47, CI green), `NEX-98` (merged PR #48, CI green), `NEX-101` (merged PR #49, CI green), `NEX-99` (merged PR #50, CI green), `NEX-102` (merged PR #52, Playwright Headless E2E CI green)
- `v3.6.0`: `NEX-100` (Master Data Active/Inactive, `_count`, Reassign — merged PR #53, CI green), `NEX-103` (Dashboard UX cleanup — merged PR #54, CI green), `NEX-104` (Dashboard 2-Zone Financial Architecture — merged PR #55, CI green), `NEX-105` (Dashboard remove nested scrollbar & tighten vertical spacing — merged PR #56, CI green), `NEX-106` (Rule #14 Pre-Code Impact Analysis & SA/BA/UX/QA Standard — merged PR #57, CI green), `NEX-94` (PII & Secret Masking in Audit Logs — merged PR #58, CI green), `NEX-91` (Thai UTF-8 Encoding & Label Integrity — merged PR #59, CI green), `NEX-92` (AI Slip Scanner Fix & 4-Layer Tests — merged PR #60, CI green), `NEX-93` (Team Invitation RBAC, IDOR, Mailer, UI & E2E — merged PR #61, CI green), `NEX-95` (Balance Reconciliation & Data Sanitizer — PR open)

### Immediate focus (`v4.0.0` — `Backlog` on Linear, ordered by Dependency & Impact per Rule #14)
1. **[NEX-96](https://linear.app/nexstra/issue/NEX-96)** (`NEX-FEAT-04`) — HttpOnly & Secure Cookies JWT migration (`v4.0.0`, *after all `v3.6.0` features & E2E stabilize*)  
2. **[NEX-97](https://linear.app/nexstra/issue/NEX-97)** (`NEX-FEAT-05`) — AES-256-GCM encryption at rest — **SA design first** (`v4.0.0`, *final phase after `NEX-94` + `NEX-95` + `NEX-96`*)  
3. Production E2E handover / release tagging (`v3.6.0`) on `main` (Solo Simplified Flow)

### Explicitly deferred / not on active board unless regression
- NEX-BUG-05 Admin Ops polish, NEX-BUG-07 API 400 — re-open only with new bug report evidence
