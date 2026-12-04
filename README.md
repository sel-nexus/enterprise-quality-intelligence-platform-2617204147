# EQIP static demonstration

This slice provides a simulated enterprise overview, mock persona selector, navigation shell and a local permission example. It contains no authentication, server, live integration, or actual enterprise data. Metrics and recommendations are illustrative, not calculated or authoritative. Future workspaces are labelled unavailable; only the overview is implemented.

## Run locally

Requires Node 20 or newer. From `frontend/`, run `npm install` and `npm run dev`. No environment variables or secrets are required. Build with `npm run build`; output is `frontend/dist`. The Public Sans font is bundled locally. Persona, segment, navigation preference and the mock action are stored in browser localStorage; clearing browser storage resets them. Storage restrictions fall back to an in-memory session.

## Verify

From `frontend/`, run `node node_modules/vitest/vitest.mjs run src/data/store.test.js src/pages/Overview.test.jsx`. Browser tests are authored in `e2e/overview.spec.js`; run `npm run test:e2e` after installing the matching Playwright Chromium browser. These are separate from the unit tests.

## Deploy

Vercel uses root `vercel.json`; alternatively build the image with `docker build -t eqip-demo frontend` and serve port 80. Both configurations fall back to the SPA entry for deep links. Unimplemented paths display a not-found state rather than pretending to provide a workspace.
