# AGENTS.md — Nexworth (all AI coding agents)

This file applies to **every** agent/tool working in this repository: Cursor, Claude Code, Codex, GitHub Copilot, Gemini, Antigravity, Windsurf, Continue, subagents, etc.

## Read first (mandatory)

1. **[.cursorrules](.cursorrules)** — full mandatory project rules (#1–#14)
2. **[docs/ENGINEERING_REVIEW_STANDARD.md](docs/ENGINEERING_REVIEW_STANDARD.md)** — Pre-Code Impact Analysis, Dependency-First Ordering & SA / BA / UX-UI (Jakob Nielsen) / QA Review Standard (#14)
3. **[docs/standards/Development & Git/GIT_WORKFLOW.md](docs/standards/Development%20&%20Git/GIT_WORKFLOW.md)** — Solo Simplified Git Flow
4. **`docs/standards/`** — QA, testing, architecture standards (submodule; sync if empty)

If `docs/standards` is empty:

```bash
git -c protocol.file.allow=always submodule update --init --recursive
```

## Solo Simplified Git Flow (mandatory)

Do **not** use classic GitFlow (`develop`, `release/*`).

| Action | Rule |
|--------|------|
| Default branch | `main` |
| Feature work | `feature/NEX-xxx` branched from `main`, merge back to `main` |
| Production emergency | `hotfix/NEX-xxx` → `main` |
| Release | git tag `vX.Y.Z` (no `release/*` branches) |
| Scope | One branch = one ticket / one concern |

```bash
git checkout main && git pull
git checkout -b feature/NEX-xxx
# ... implement, test, commit ...
git checkout main && git pull
git merge feature/NEX-xxx
git branch -d feature/NEX-xxx
```

Tiny safe edits (typo / docs / one-line rule) may commit directly on `main` after pull.

## Mandatory Pre-Code Impact Analysis & 4-Discipline Review (#14)

Never edit code blindly. Before implementing or modifying code, **every** agent MUST follow [docs/ENGINEERING_REVIEW_STANDARD.md](docs/ENGINEERING_REVIEW_STANDARD.md):

1. **Order work by Dependency & Impact** — Security/Data-Integrity Foundations → High-Impact Bugs / Quick Wins → Core Features → Cross-Cutting Architecture Migrations.
2. **Run Pre-Code Impact Analysis** — grep across all workspaces (`api`, `web`, `bot`, `packages/*`, `tests/`) to check Producers/Consumers, Schema/Migration, Backward Compatibility, Mutation/Concurrency Risk, Rollback Safety, and Test Blast Radius before editing (paired with Rules #1–#3 permission check).
3. **Apply 4-Discipline Shift-Left Review**:
   - **SA:** clean boundaries, no duplication, atomic `$transaction` + `FOR UPDATE`, IDOR/PII/security safety.
   - **BA:** accurate financial domain rules, unambiguous BDD ACs in Linear, edge cases (`0`, negative, inactive, timezone, TH/EN i18n).
   - **UX/UI (Jakob Nielsen's 10 Usability Heuristics):** visibility of status, real-world match, user control, consistency, error prevention, recognition over recall, efficiency, minimalist layout/proximity, clear error recovery, contextual help.
   - **QA (Shift-Left):** design happy/edge/security/layout test scenarios upfront, enforce `data-testid` (#11), and execute the 4-layer testing pipeline (#13).

## Mandatory Post-Code Testing Pipeline (#13)

After writing or modifying code, **every** agent MUST execute tests in this exact sequence covering all 4 layers (**Unit**, **Functional**, **Integration**, **E2E**) before opening/merging a PR:

1. **API Logic Tests first** — Unit tests + Functional controller tests + Real PostgreSQL / Staging DB Integration tests (`Fastify server.inject` → real Postgres, non-destructive isolated org cleanup, NO Prisma mocks per #4/#9) + `tsc --noEmit` & `build:api`.
2. **UI Tests second** — Unit & Functional component/page tests (`apps/web/src/tests/*.test.tsx`, Vitest + Testing Library) covering rendering, sorting/filtering, form flows, double-submit guards, i18n, and `data-testid`s + `tsc --noEmit` & Web build.
3. **Headless Browser UI E2E Tests third** — Automated **headless** browser E2E tests (Playwright Chromium `--headless`, using `data-testid` locators per #11 and POM per `docs/standards/playwright_automation_standard.md`) verifying full user flows across Web → API → DB.
4. **CI & Green Gate** — Wire new test suites into `.github/workflows/ci.yml`; if any stage fails, fix root causes and re-run until 100% green (#6–#8).

## Other must-follow rules (summary)

- Ask permission before changing existing functions, parameters, or doing refactors (`.cursorrules` #1–3).
- No Prisma mock data; tests use **staging DB** (#4–5, #9).
- After fixes: no red-line errors; add/run tests for new logic and follow the 4-layer pipeline above (#6–8, #13).
- Task tracking in **Linear** (`https://linear.app/nexstra/project/nexworth-e592eb9b83b5/issues`, Team `Nextra` / Project `Nexworth`) + sync summary in `docs/IMPLEMENTATION_PLAN.md` (#10; `docs/jira-cards/` is archive only).
- UI: every interactive element needs `data-testid` in format `[module]-[feature]-[elementtype]-[xxx]` (#11).

## Claude Code

See also [CLAUDE.md](CLAUDE.md) for Claude-specific entry notes (same rules apply).

## Skill (Cursor agents)

When available, follow `.agents/skills/project-workflow/SKILL.md` for the same Solo Simplified Flow.
