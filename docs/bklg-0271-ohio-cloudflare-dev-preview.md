# BKLG-0271 — Ohio Cloudflare DEV preview verification

This is a **DEV preview** handoff only. It is not a production release authorization.

## Current paths and authority
- Frontend branch: `bklg-0271-ohio-onboarding-dev`, draft PR #365.
- Predicted Cloudflare Pages branch host (branch name shortened by the repository's DEV parity workflow): `https://bklg-0271-ohio-onboarding-de.mydriveventure-dev.pages.dev/`
- Canonical DEV site: `https://mydriveventure-dev.pages.dev/`.
- Cloudflare frontend must select Supabase DEV project `safwylxxhywbsfxpmchd` using `assets/js/environment-config.js`.
- Supabase DEV Edge Functions are **independent** of Cloudflare Pages deployments; updating one does not update the other.
- Production frontend `main` is not part of this work. Keep the PR DRAFT and do not merge without the separate production release gate.

## Branch preview checklist
1. In Cloudflare Pages for project `mydriveventure-dev`, confirm the branch deployment for `bklg-0271-ohio-onboarding-dev` completed successfully after this branch push. Do not assume PR creation alone triggered a deployment.
2. Open the branch-preview host. Confirm it loads and has the expected `/family/`, `/registration-review/` and `/log/` paths.
3. Compare live contents of `assets/js/family-license-stages.js`, `assets/js/family.js`, `assets/js/family-bootstrap.js`, `assets/js/registration-review.js` with PR source. At minimum check the Ohio launch-status gating, TIPIC/probationary options while enabled, and state-neutral fallback while disabled.
4. Confirm runtime `window.DV_ENVIRONMENT_CONFIG.projectRef === 'safwylxxhywbsfxpmchd'`. Stop if production project ref or login redirects to the production hostname.
5. Sign in as the authorized DEV synthetic Grown-Up and execute the BKLG-0271 backend UAT plan in `SCOdad/drive-venture-backend/docs/bklg-0271-ohio-dev-human-uat.md`.
6. If the Cloudflare build does not run after a branch push, inspect `Pages > mydriveventure-dev > Settings > Builds & deployments` and Git connection/branch preview controls; record a screenshot and branch deployment status. Do **not** deploy or merge `main` to compensate.

## Acceptance
A GitHub Actions source-contract PASS **does not** prove a Cloudflare deploy. Require an actual Pages deployment record, served-file parity, and authenticated DEV preview verification.
