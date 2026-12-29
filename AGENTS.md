# CrownPrism Engineering Guidelines (AGENTS.md)

Read this file alongside `PROGRESS.md` and `FEATURES.md` before modifying CrownPrism.

## Non-Negotiable Engineering Rules

1. **Zero Comments in Application Source Code**: Never add `//`, `/* */`, or `#` comments in `apps/`, `packages/`, or `engines/`. Run `pnpm check:comments` before finishing any task. Document decisions in Markdown files instead.
2. **No Accounts, No Tracking, No Fake Behavior**: Never add login screens, payment gates, forced watermarks, fake progress timers, dead UI buttons, or placeholder outputs.
3. **Single Tool Registry**: Add new tools exclusively through `packages/tool-registry/src/tools.ts`. Routes, search, command palette, sitemap, related tools, and workflow compatibility derive automatically.
4. **Binary Signature First**: Never trust file extensions. Use `@crownprism/file-validation` on the client and `engines/security/validation.py` on the server.
5. **Privacy Invariant**: Local-Only Mode must never initiate upload requests. Passwords must never enter logs, localStorage, analytics, or exported workflow JSON.
6. **Strict Typing**: Maintain zero TypeScript errors (`pnpm typecheck`) and full Pydantic v2 validation in FastAPI.
7. **Verify Real Outputs**: Never mark a feature verified in `FEATURES.md` until automated tests generate, download, reopen, and validate the actual output binary.
