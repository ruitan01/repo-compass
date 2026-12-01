# Contextual explanations for graph concepts (imports, importers, cycles, type-only)

Labels: v2, priority:P2, area:guidance
Estimate: S (2–3 h)

## Why
This is priority 2 in V2_PLAN.md. It's missing from the latest priority list, but it addresses the same user-testing finding: beginners don't know what "imported by 23 files" or a two-way edge means for them.

## Scope
- Short "What does this mean?" disclosures or tooltips for: Imports, Imported by, two-way (cycle) edges, type-only edges, alias, unresolved, packages.
- Example copy: "Imported by many files: changes here can affect a lot of the codebase, so it's often a core building block." / "Two-way dependency: these files import each other. That can be intentional, but it can make the code harder to change."
- Accessible by keyboard and screen reader (a button with a popover, or `<details>`), dismissible, and not shown on every hover.
- Legend items link to the same explanations.

## Acceptance criteria
- [ ] Each concept has a short (at most 2 sentences), accurate explanation that can be reached by mouse, keyboard and touch.
- [ ] No layout shift in the panel at 390 px or 1440 px.
- [ ] Lint and build pass; deployed and verified.
