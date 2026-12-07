# Nexworth Multi-Discipline Engineering Review Standard (Rule #14)

> **Applies to:** Every developer and AI coding agent (Cursor, Claude Code, Codex, Copilot, Antigravity, subagents) working in Nexworth.  
> **Enforced by:** `.cursorrules` #14, `AGENTS.md`, `CLAUDE.md`, and `.agents/skills/project-workflow/SKILL.md`.  
> **Core Principle:** **Never edit blindly.** Before writing or changing code, order work by **dependency & impact**, run a **Pre-Code Impact Analysis**, and validate the design across **4 engineering disciplines: SA · BA · UX/UI (Jakob Nielsen) · QA**.

---

## 1. Dependency-First & Impact-Based Work Ordering

When tackling multiple tickets or tasks, **do not** pick tasks arbitrarily. Always sequence work in this order to prevent rework and cascading breakage:

1. **Security & Data-Integrity Foundations first** — fixes that protect every subsequent feature (e.g., PII masking in `AuditLog`, atomic transactions, auth/IDOR guards, schema integrity).
2. **High-Impact Bugs & Quick-Win Stabilizations second** — close defects that block daily usage or break CI/regression safety nets.
3. **Core Product Features third** — build features on top of the stabilized foundation, respecting upstream/downstream dependencies.
4. **Cross-Cutting / Breaking Architecture Migrations last** — changes affecting transport, auth cookies, or database encryption at rest belong in a dedicated phase *after* current-release features stabilize and data is sanitized.

---

## 2. Mandatory Pre-Code Impact Analysis (Before Any Code Edit)

Before modifying existing code (alongside requesting permission per `.cursorrules` #1–#3), grep the codebase across **all workspaces** (`apps/api`, `apps/web`, `apps/bot`, `packages/*`, `tests/`) and explicitly analyze:

| Check | Questions to Answer Before Coding |
|---|---|
| **1. Scope & Blast Radius** | Which files, functions, API endpoints, stores, and workspaces are touched? |
| **2. Producers & Consumers** | Who writes this data and who reads it (UI pages, charts, bots, cron/scripts, admin tools, existing tests)? |
| **3. Data & Schema Impact** | Does this require a Prisma schema change, boot migration (`runSchemaMigrations` in `server.ts`), or data backfill? Is it safe on zero-downtime Production deploy? |
| **4. Backward Compatibility** | Will existing API clients, `localStorage` states, or legacy DB rows (`null` fields, old categories) continue working safely? |
| **5. Side-Effects & Mutation Risk** | Could middleware/helpers accidentally mutate in-memory return objects, break concurrency (`$transaction` + `FOR UPDATE`), or degrade latency? |
| **6. Rollback & Safety** | If something goes wrong in production, can this change be safely reverted without corrupting financial balances or user data? |
| **7. Test Blast Radius** | Which existing Unit, Functional, Real-Postgres Integration, and Playwright E2E suites are affected or must be expanded? |

---

## 3. Shift-Left Multi-Discipline Review (4 Hats Before Coding)

Evaluate every feature, bug fix, or refactor through all **4 disciplines** before writing code:

### A. SA — System / Software Architecture
- **Audit existing code first:** Never duplicate existing models, routes, hooks, or utilities.
- **Separation of concerns & clean contracts:** Keep business logic decoupled from transport/UI; define explicit TypeScript types and Zod validation schemas.
- **Transactional & Ledger Integrity:** Multi-row financial mutations MUST execute atomically inside `prisma.$transaction(async (tx) => ...)` using `tx` exclusively (never mix root `prisma.*` inside `$transaction` — prevents self-deadlock) and `FOR UPDATE` row locking where concurrent edits can race.
- **Security by Design:** Enforce `organizationId` tenant isolation (IDOR prevention), RBAC guards, secret/PII masking in logs, proper HTTP status codes (never mask DB `503` outages as `401 Unauthorized`), and zero secrets in client bundles.
- **Performance & Resilience:** Run independent DB queries with `Promise.all`, avoid N+1 loops, keep audit/telemetry writes non-blocking, and handle cold-start / empty / null states gracefully.

### B. BA — Business Analysis & Domain Integrity
- **Domain Accuracy (Personal Finance & Accounting):** Respect real-world financial semantics (e.g., **Balance Sheet = live point-in-time snapshot** vs **Cashflow Statement = period flow**; `BALANCE_ADJUSTMENT` is never income/expense cashflow; linked 2-leg transfers must never double-count; ratios must be guarded against impossible values like negative Emergency Fund months).
- **Clear BDD Acceptance Criteria:** Frame requirements as unambiguous `Given / When / Then` behaviors synced in **Linear** (Rule #10).
- **Edge-Case Completeness:** Explicitly check `0`, negative numbers, decimal precision (`round2`), empty datasets, inactive accounts/banks/types, timezone/UTC boundaries, and TH/EN i18n parity (`apps/web/messages/th.json` & `en.json`).
- **No Unintended Scope Creep:** Solve the exact root cause cleanly without breaking adjacent user workflows.

### C. UX/UI — Jakob Nielsen's 10 Usability Heuristics (NN/g)
Apply **Jakob Nielsen's 10 Usability Heuristics** to every UI change:

| # | Heuristic | Concrete Application in Nexworth |
|---|---|---|
| **1** | **Visibility of System Status** | Show loading skeletons/spinners, saving states, active filter/period badges (`ณ ปัจจุบัน` vs `ธ.ค. 2569`), and clear success/error feedback toasts. |
| **2** | **Match Between System & Real World** | Speak natural Thai/English financial language (`รายรับประจำงวด`, `สินทรัพย์สุทธิ`, `ชำระบัตรเครดิต`) instead of internal enums (`LIABILITY_PAYMENT`, `TRANSFER_IN`); separate Balance Sheet from Period Cashflow intuitively. |
| **3** | **User Control & Freedom** | Provide clear Cancel/Close/Back actions, safe non-destructive Reassign/Deactivate flows instead of hard deletes that orphan history, and easy modal dismissal. |
| **4** | **Consistency & Standards** | Follow consistent layout patterns, `th-TH` currency formatting (`฿1,234.56`), color semantics (`emerald` = positive/safe, `amber` = watch, `rose` = liability/expense/danger), and predictable control placement across pages. |
| **5** | **Error Prevention** | Guard against double-submits (disable submit button while saving), filter inactive accounts/banks/types from new-entry dropdowns, validate required fields before POST/PUT, and require confirmation before destructive actions. |
| **6** | **Recognition Rather Than Recall** | Show full account/category names without harsh truncation or hidden horizontal sliders, display item counts (`_count`), keep filter controls visibly paired with the data they control (Proximity Principle), and default to the current calendar year on fresh load. |
| **7** | **Flexibility & Efficiency of Use** | Support power-user workflows such as `"บันทึกและเพิ่มต่อ"` (Save & Add Another with full reset + autofocus), sortable table headers, customizable dashboard widgets, and compact icon triggers. |
| **8** | **Aesthetic & Minimalist Design** | Remove redundant buttons, nested scrollbars, and visual clutter; preserve clean visual hierarchy so high-signal numbers stand out immediately. |
| **9** | **Help Users Recognize, Diagnose & Recover from Errors** | Display plain-language, actionable Thai/English error messages (never raw JSON, `[object Object]`, or opaque status codes) and tell users how to fix the issue. |
| **10** | **Help & Documentation** | Include concise subtitles, target benchmark hints (`เป้า: ≥ 20%`), tooltips on icon-only controls (`title` + `aria-label`), and clear inline form placeholders. |

### D. QA — Shift-Left Quality Assurance
- **Design Test Scenarios Before Coding:** Identify happy paths, boundary/negative inputs, permission/IDOR cases, concurrency/double-submit scenarios, and UI layout invariants (e.g., `scrollWidth <= clientWidth`, no nested scrollbars) *before* writing implementation code.
- **Testability by Design:** Assign stable `data-testid="[module]-[feature]-[elementtype]-[xxx]"` locators to every interactive element (Rule #11) and verify wrapper components (like `GlassCard`) forward HTML attributes to the DOM.
- **Zero-Mock Real-DB Integrity:** Validate persistence, SQL locks, and financial math against real PostgreSQL / Staging DB (Rules #4–#5, #9).
- **Mandatory 4-Layer Verification Gate (Rule #13):** Execute strictly in order — **API (Unit + Functional + Real-Postgres Integration) → Web UI (Unit + Functional + Build) → Headless Browser E2E (Playwright Chromium) → CI Green Gate** — and wire new suites into `.github/workflows/ci.yml`.

---

## 4. Quick Pre-Code Summary Template (Present to User Before Editing)

Before modifying code on non-trivial tasks, concisely report:
1. **Order / Priority Rationale** (if multiple tasks)
2. **Impact Analysis** (Files touched · Producers/Consumers · Schema/Migration · Risks & Mitigations)
3. **4-Hat Check** (SA · BA · UX/UI Nielsen · QA test plan)
4. **Permission Request** for modifying existing functions/parameters or refactoring (Rules #1–#3)
