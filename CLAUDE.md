# Nexworth — Instructions for Claude Code

Full agent rules live in [.cursorrules](.cursorrules) (MANDATORY & STRICT — read it in full), cross-vendor entry point [AGENTS.md](AGENTS.md), and testing/architecture standards in `docs/standards/`. This file surfaces the rules most relevant to how Claude Code (and other Claude agents) must start and finish work here.

## Solo Simplified Git Flow (MANDATORY)

Do **not** use `develop` or `release/*`. Source of truth: `docs/standards/Development & Git/GIT_WORKFLOW.md` and `.cursorrules` rule #12.

1. Branch from **`main`**: `git checkout main && git pull && git checkout -b feature/NEX-xxx`
2. One branch = one ticket / one concern
3. Merge back to **`main`** (PR into `main` is fine)
4. Releases: tag `vX.Y.Z` — do not create `release/*` branches
5. Hotfix only: `hotfix/NEX-xxx` from `main` → merge to `main`

Tiny safe edits (typo / docs / one-line rule) may commit on `main` after pull.

## Task Tracking (Linear, MANDATORY)

This repo tracks work in **Linear** (migrated from Jira):

- **Primary Source of Truth (Linear)**: [Nexworth Project Issues](https://linear.app/nexstra/project/nexworth-e592eb9b83b5/issues) — Team `Nextra` (`NEX`), Project `Nexworth` (`P-NEX-2`)
- **In-repo Board Summary**: `docs/IMPLEMENTATION_PLAN.md` — keep synced with Linear issue IDs (`NEX-xx`)
- **Archive**: `docs/jira-cards/` is legacy archive only — do **not** create new cards in Jira or `docs/jira-cards/`.

Before implementing anything (feature, fix, or refactor):

1. Create or update the issue in **Linear** (Team `Nextra`, Project `Nexworth`) with clear description, labels (`Bug`/`Feature`/`Improvement`), priority, and Acceptance Criteria checkboxes, and reference its `NEX-xx` ID in `docs/IMPLEMENTATION_PLAN.md`.
2. Move the Linear issue to `In Progress` and tick `[x]` on each sub-task/AC the moment it's actually done — not batched at the end.
3. When done, update the Linear issue (`Done`, or keep `In Progress` if pending prod verify) with Technical Notes (files touched, migrations run, tests added, PR link) and update `docs/IMPLEMENTATION_PLAN.md`.

This applies to every agent/subagent that writes code in this repo — never skip it, even for small changes.

See also: `.cursorrules` rules #10–#12, `AGENTS.md`, and `docs/standards/Development & Git/GIT_WORKFLOW.md`.

## UI data-testid (MANDATORY)

Every interactive element needs `data-testid="[module]-[feature]-[elementtype]-[xxx]"`. Reuse IDs from `docs/standards/QA & Testing/e2e-locators-map.md`. See `.cursorrules` rule #11.
