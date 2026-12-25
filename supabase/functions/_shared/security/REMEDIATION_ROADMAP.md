# VSAS Security Remediation Roadmap

This plan is intentionally staged. Do not apply production migrations until the live database inventory, backup, and staging tests are complete.

## Phase 0 — Protect the environment
1. Confirm the production Supabase project reference and hosting domain.
2. Take a verified database backup and export Storage bucket/policy configuration.
3. Confirm who holds Supabase Owner access and who approves production changes.
4. Exclude `.git/`, `supabase/.temp/`, local env files, and editor metadata from future ZIPs.
5. Run a full Git-history secret scan. Rotate any real secret found in history.
6. Create an isolated staging Supabase project with test accounts for all roles.

**Exit criteria:** backup verified; staging environment ready; secret scan reviewed; no production data used for destructive tests.

## Phase 1 — Live inventory (read-only)
Run `sql/READ_ONLY_LIVE_SUPABASE_AUDIT.sql` in the intended project. Record:
- Every public table/view and whether RLS is enabled/forced.
- Every policy and its `USING` / `WITH CHECK` expression.
- Table/sequence/function grants to `anon` and `authenticated`.
- SECURITY DEFINER functions and their `search_path`.
- Storage bucket privacy and all Storage policies.
- Presence and columns of all `vsas_*` workforce tables.
- Realtime publication membership for workforce tables.

Compare this evidence to the frontend and migration history. Do not paste secrets or employee rows into reports.

**Exit criteria:** canonical schema inventory and list of gaps approved.

## Phase 2 — Permission model approval
Approve the role matrix in `ROLE_PERMISSION_MATRIX_PROPOSAL.md`. Confirm whether Managers can publish announcements, broadcast notifications, manage departments, and view/manage all company documents. Confirm whether HR and CEO have the same rights or narrower rights. Define a distinct permission for each operation.

**Exit criteria:** signed-off permission matrix; no implicit “all manager roles can do everything” assumption.

## Phase 3 — Critical backend and database hardening
Priority order:
1. Implement/verify RLS and grants for every workforce table.
2. Ensure staff-owned rows use `auth.uid()`/profile identity in RLS, not client-supplied IDs.
3. Ensure manager operations are scoped to assigned departments or explicit permission grants.
4. Enforce valid status transitions for tasks, leave, tickets, and reviews in trusted database/backend code.
5. Restrict review data so staff can only read published reviews belonging to themselves.
6. Restrict leave records so staff can create/read/cancel their own pending requests; only approved reviewers can decide them.
7. Restrict helpdesk messages and attachments to ticket participants and authorized support staff.
8. Restrict task status changes to assigned staff and permitted workflow transitions; prevent staff from changing assignee, creator, review outcome, or priority.
9. Audit all privileged writes and make audit rows append-only for browser roles.
10. Verify Storage policies for every attachment bucket; use private buckets and authorized signed downloads.

Use additive migrations where possible. Review every `SECURITY DEFINER` function, execution grant, search path, and fully qualified object reference.

**Exit criteria:** role-based positive and negative database tests pass in staging.

## Phase 4 — Privileged Edge Function hardening
1. Replace broad role-set authorization with operation-level permission checks.
2. Re-check active account status and current database role for every privileged request.
3. Define a single exact CORS allowlist and test preflight and actual responses.
4. Add durable shared rate limits; do not rely solely on in-memory maps.
5. Add idempotency to operations that create records or trigger email/notifications.
6. Use generic client errors; log structured request IDs and safe internal diagnostics.
7. Limit request body size and file count; validate file signatures and content.
8. Replace admin-entered temporary passwords with Supabase invitation/one-time recovery links.
9. Keep service-role credentials only in Supabase Edge Function secrets.

**Exit criteria:** unauthenticated, wrong-role, inactive-user, malformed-input, replay, and rate-limit tests all behave as expected.

## Phase 5 — Browser, PWA, and session hardening
1. Inventory every DOM HTML sink and untrusted data source.
2. Replace text-only `innerHTML` templates with DOM APIs and `textContent`.
3. Sanitize any required rich HTML using a maintained allowlist sanitizer.
4. Add CSP in report-only mode at the production host; fix violations; then enforce.
5. Add `X-Content-Type-Options: nosniff`, `Referrer-Policy`, restrictive `Permissions-Policy`, and clickjacking protection (`frame-ancestors`).
6. Enable HSTS only after HTTPS and subdomain readiness are confirmed.
7. Preserve the service worker rule: never cache authenticated pages, sensitive data, Supabase API responses, or signed URLs.
8. Evaluate an HttpOnly-cookie/BFF design for session tokens; do not make a partial storage change that breaks refresh and logout.
9. Clear user-scoped caches and realtime channels on logout/account switch.

**Exit criteria:** XSS payload tests fail safely; CSP is enforced without breaking the application; session/logout/account-switch tests pass.

## Phase 6 — Privacy and document protection
1. Convert avatars to private storage using an object-path migration.
2. Update avatar display to obtain signed URLs for authorized viewers.
3. Confirm document access after recipient revocation and account deactivation.
4. Confirm no public document or avatar URLs remain where privacy is expected.
5. Validate file type by signature, size, extension, and allowed content types.
6. Consider malware scanning/quarantine for uploaded office documents and PDFs.

**Exit criteria:** anonymous and unauthorized role tests cannot retrieve protected files.

## Phase 7 — Monitoring, incident response, and dependency hygiene
1. Add structured security event logging and alert thresholds.
2. Alert on repeated authentication failures, privilege changes, mass document access, and repeated denied requests.
3. Ensure logs do not contain passwords, bearer tokens, private keys, or document contents.
4. Run `npm audit`/approved dependency scanning and review the Supabase JS CDN version.
5. Run Gitleaks/TruffleHog against the entire Git history.
6. Document account disablement, token/session revocation, secret rotation, backup restoration, and incident escalation.

**Exit criteria:** alerts tested; dependency findings triaged; secret scan clean or rotated; incident runbook approved.

## Phase 8 — Release gate
Production rollout requires:
- Verified backup and rollback plan.
- All migrations applied to staging first.
- All Edge Functions deployed and tested in staging.
- All five roles tested independently.
- Direct REST and Storage negative tests passing.
- Security smoke and integration suites green.
- Hosting headers verified from the public response.
- Auth invite/recovery tested.
- No unresolved Critical/High findings without written risk acceptance.

Roll out in a maintenance window, monitor logs, and keep a tested rollback path.
