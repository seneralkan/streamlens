# Contributing Guide

Thank you for contributing to StreamLens! This guide will help you set up your
development environment and submit your changes.

## Development Environment

Prerequisites: Node.js 18+ and VS Code 1.85+.

```bash
npm run install:all   # root + webview-ui dependencies
npm run build         # build the webview + extension host
```

Start the Extension Development Host with F5.

## Project Structure

- `src/` — Extension host (Node.js / VS Code API)
- `shared/` — Host ↔ webview ortak tipleri
- `webview-ui/` — React + Tailwind frontend (Vite)
- `.github/plans/streamlens/` — Phased roadmap

## Coding Standards

- TypeScript strict mode.
- Before submitting changes, run `npm run lint` and `npm run format`.
- The host and webview communicate only through the typed `{ command, payload }`
  contract in `shared/messaging.ts`.
- Credentials must never be written as plaintext to state or logs; use only
  `SecretStorage`.

## Commits and PRs

- Prefer small, focused commits.
- Mention the relevant phase and purpose of the change in the PR description.
- Add tests for new behavior whenever possible.

## Phase-Based Development

New features are planned according to the phases in the [roadmap](.github/plans/streamlens/README.md).
When contributing to a phase, make sure you meet the acceptance criteria in its
corresponding phase file.
