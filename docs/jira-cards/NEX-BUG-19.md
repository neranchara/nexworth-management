# Jira Card: NEX-BUG-19
**Status**: [COMPLETED] ✅ (pending production deploy to take effect)
**Priority**: Critical (production — recording credit card payments and manual balance edits fail with 500)
**Assignee**: Antigravity
**Epic**: Hotfix: Production Deploy Blockers

## Description
Recording a credit card payment transaction (e.g. category `ชำระหนี้`, FROM `กสิกร Cashflow`, TO `💳 บัตรเครดิต UOB`, amount `10000`) returns `500 Internal Server Error` from `POST /api/v1/transactions` with toast `Save failed: Internal Server Error`.

## Root Cause
Two compounding gaps on production (same root pattern as `NEX-BUG-17` + `NEX-BUG-18`):
1. **Missing Postgres enum values in boot migration (`apps/api/src/server.ts`)**: `NEX-FEAT-09` (`LIABILITY_PAYMENT`) and `NEX-FEAT-12` (`BALANCE_ADJUSTMENT`) added values to `enum TransactionBehavior` in `packages/database/schema.prisma` and ran `prisma db push` on staging only. Production relies on `runSchemaMigrations()` at server boot, which only added `'LEND_OUT'` and `'LEND_REPAY'`. Querying `type: { behavior: 'LIABILITY_PAYMENT' }` (or `'BALANCE_ADJUSTMENT'`) fails in PostgreSQL with `invalid input value for enum "TransactionBehavior"`.
2. **`getSystemCategory()` cannot auto-create a missing `TransactionType` (`apps/api/src/controllers/transaction.controller.ts`)**: Even after enum values exist, existing production organizations have no `TransactionType` row for `LIABILITY_PAYMENT` or `BALANCE_ADJUSTMENT` (backfill scripts were staging-only and imported `lib/prisma.ts`). Unlike `loan.controller.ts`'s `getCategory()`, `getSystemCategory()` returns `null` when no `TransactionType` exists for that `behavior`, causing `createTransactionHandler` (line 394) and `postBalanceAdjustmentAndGetRecord` (`financial-record.controller.ts` line 40) to throw 500.

## Acceptance Criteria
- [x] `runSchemaMigrations()` in `apps/api/src/server.ts` adds `'LIABILITY_PAYMENT'` and `'BALANCE_ADJUSTMENT'` to Postgres enum `"TransactionBehavior"` idempotently on boot.
- [x] `getSystemCategory()` in `apps/api/src/controllers/transaction.controller.ts` auto-creates the missing `TransactionType` for the organization (using `BEHAVIOR_METADATA` including `assetMultiplier`/`liabMultiplier` and canonical Thai type names, with unique-name collision protection) and never falls back to another organization's `TransactionType`.
- [x] Unit tests cover `getSystemCategory()` auto-heal paths (missing type+category, existing type, existing category missing `systemKey`, name collision) and pass alongside the existing `apps/api` test suite.
- [x] `npx tsc --noEmit` clean in `apps/api` (no red-line errors).
- [ ] **[NEEDS VERIFY]** After deploy to production: recording a credit card payment transfer succeeds (`201 Created`) and decreases the credit card liability balance.

## Technical Notes
**Files touched:**
- `apps/api/src/server.ts` — added `ALTER TYPE "TransactionBehavior" ADD VALUE IF NOT EXISTS 'LIABILITY_PAYMENT'` and `'BALANCE_ADJUSTMENT'` in `runSchemaMigrations()`.
- `apps/api/src/controllers/transaction.controller.ts` — updated `getSystemCategory()` with `DEFAULT_SYSTEM_TYPE_NAMES` + org-scoped auto-creation of missing `TransactionType` (populating `defaultDirection`, `isExpenseLike`, `cashflowBucket`, `assetMultiplier`, `liabMultiplier` from `BEHAVIOR_METADATA`, with unique-name collision guard) and removed cross-org fallback lookup.
- `apps/api/src/tests/controllers/transaction.controller.test.ts` — added 7 unit tests covering all `getSystemCategory()` paths (`LIABILITY_PAYMENT`, `BALANCE_ADJUSTMENT`, name collision, existing type/category reuse, unknown behavior).
- `docs/IMPLEMENTATION_PLAN.md` & `docs/jira-cards/NEX-BUG-19.md` — ticket tracking.

**Verification:**
- `npx tsc --noEmit` in `apps/api` — clean (0 errors).
- `npm run build` in `apps/api` — clean (0 errors).
- `npx vitest run` in `apps/api` — all 15 unit test suites passed (122/122 tests, including 7/7 new tests in `transaction.controller.test.ts`, 40/40 in `p6_transaction_behavior.test.ts`, 7/7 in `financial-record.controller.test.ts`, 3/3 in `asset_note_persistence.test.ts`). Note: 11 DB-dependent integration suites could not connect because local Docker `stg_nexworth_db` (`localhost:5432`) was not running during verification.
- No manual production backfill script required: on Render deploy, `runSchemaMigrations()` adds both enum values automatically at boot, and `getSystemCategory()` auto-creates each organization's `TransactionType` and `TransactionCategory` on first use.

