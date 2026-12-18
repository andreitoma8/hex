# Hex

## Brand

- Product name: **Hex** (lowercase `hex` in CLI and code, title case `Hex` in docs)
- CLI command: `hex`
- Output directory: `.hex/`
- Dashboard package: `hex-dashboard`

## Checks

- `npx tsc --noEmit` and `npx tsc --noEmit -p dashboard`: typecheck the CLI and the dashboard.
- `npm test`: vitest.
- `npm run lint`: prettier `--check` (`npm run format` fixes it). `.prettierignore` leaves out the
  vendored skills, whose scripts parse their files at fixed offsets, and `src/facts/__fixtures__/`,
  which is generated compiler output.

## Dashboard

The design system (principles, typography, color tokens, layout, components, motion, what to
avoid) is in `dashboard/CLAUDE.md`; Claude Code loads it when working in `dashboard/`.
