# VSAS Comprehensive Security Assessment

**Project:** Visual Vertex Staff Administration System (VSAS)  
**Review basis:** Supplied `Vertex Staff Management system.zip`  
**Review type:** Static source-code and migration review  
**Date:** 25 December 2026  
**Status:** Phase 1 repository review completed; live verification outstanding

## 1. Executive summary

VSAS already contains meaningful security controls. The supplied repository includes Supabase Auth, role checks in privileged Edge Functions, PostgreSQL RLS policies, storage policies, input validation utilities, attendance triggers, private document storage, signed document URLs, and a security smoke test.

However, the repository is not yet at a point where the entire application can be described as strongly secured. The most important gap is the inability to establish the security state of the newer workforce modules from the supplied migrations. The frontend directly reads and writes several `vsas_*` tables, but no definitions or RLS policies for those table names appear in the supplied migration files. The live database must be inspected before those modules can be trusted with staff data.

Other significant issues are broad role groupings, public avatar reads, process-local rate limiting, persistent browser token storage, missing deployable HTTP security-header configuration, and a failing existing security smoke test.

**No claim is made that the live production database is vulnerable or secure.** The findings distinguish source-confirmed facts from risks that require live verification.

## 2. Review scope and method

The ZIP contains 128 non-directory project files outside the `.git` directory, including frontend pages and scripts, Supabase migrations and Edge Functions, Vertex AI modules, PWA assets, security documentation, package metadata, and tests. The review examined the security-relevant source and documentation, all five supplied SQL migration files, both privileged Edge Functions, the shared request-guard utilities, authentication/session handling, workforce frontend operations, the Document Centre, service worker behavior, and the existing Node smoke test.

Static searches were used to locate DOM HTML sinks, browser storage usage, API/table references, migration definitions, role checks, security headers, and likely secret material. The current source tree scan did not identify a literal private key, Resend API key, or service-role key value. The Supabase publishable key in `js/supabase.js` is designed for browser use and is not itself a secret; it must be protected by RLS and correct grants.

### Not performed
- No live Supabase database connection or schema introspection.
- No live Storage/RLS test using real role accounts.
- No production Edge Function invocation.
- No authenticated penetration test.
- No production hosting-header test.
- No external dependency vulnerability audit (network access/package registry was unavailable).
- No exhaustive secret-history scan with a dedicated tool such as Gitleaks/TruffleHog.
- No destructive or intrusive testing.

## 3. Existing controls confirmed in source

The following controls are present in the supplied repository:

1. `supabase/config.toml` sets `verify_jwt = true` for `create-staff` and `manage-vsas`.
2. `create-staff/index.ts` authenticates the caller and uses an Admin-only authorization path before creating staff accounts.
3. `manage-vsas/index.ts` independently looks up the caller's profile role. Role changes, account-status changes, and staff deletion have explicit Admin-only checks.
4. Shared Edge Function utilities validate request bodies, reject dangerous object keys, apply field allowlists, validate values, and enforce request-size limits.
5. The `20260906000000_security_hardening.sql` migration removes the permissive legacy profile insert policy, revokes broad browser profile writes, and grants only selected profile columns for authenticated updates.
6. Attendance integrity is enforced in a database trigger in the security-hardening migration.
7. The Document Centre migration creates a private `vsas-documents` bucket if its preflight checks permit it, defines document access functions and policies, and uses manager checks for management actions.
8. `js/document-center.js` requests signed document URLs with a 600-second lifetime.
9. The service worker deliberately skips cross-origin requests, non-GET requests, and authenticated HTML pages; its stated cache design is materially safer than caching staff pages or Supabase API responses.
10. The Vertex AI code contains dedicated security and access-control modules, and the existing audit describes safe DOM rendering for untrusted AI/research content.

These are source-presence observations, not proof that the corresponding migrations and functions are deployed in production.

## 4. Findings and priorities

### VSAS-SEC-001 — Workforce data access cannot be verified from the supplied migration chain
**Priority: Critical / release blocker until verified**  
**Evidence:** `js/workforce.js` directly queries and mutates:
- `vsas_tasks`
- `vsas_leave_requests`
- `vsas_performance_reviews`
- `vsas_helpdesk_tickets`

It also updates task status, ticket status, leave status, and creates task, leave, helpdesk, and performance records directly from the browser's Supabase client.

None of those four `vsas_*` table names appears in the supplied `supabase/migrations/*.sql` files. `SUPABASE_EXPANSION.md` says the workforce frontend was originally mock/localStorage functionality and that backend tables and RLS were future work. The same document lists generic names such as `tasks`, `leave_requests`, `performance_reviews`, and `helpdesk_tickets`, which do not match the `vsas_*` names used by the current frontend.

**Risk:** If corresponding live tables exist without complete RLS, grants, constraints, and transition rules, users may read or modify another employee's records or perform unauthorized approvals. If the tables do not exist, features may fail. The repository cannot settle which condition applies.

**Required action:** Run the read-only live database inventory. Identify the exact live tables, columns, RLS status, policies, grants, triggers, and realtime publication membership. Then create a versioned migration plan and role-specific tests. Do not infer live security from frontend filtering such as `.eq("requester_id", user.id)`; that filter is not an authorization boundary.

### VSAS-SEC-002 — Broad manager role group has access to powerful management operations
**Priority: High**  
**Evidence:** `supabase/functions/manage-vsas/index.ts` defines `managers` as `admin`, `hr`, `manager`, and `ceo`. The same group passes the function's top-level authorization. The function separately restricts role changes, account-status changes, and deletion to Admin, but other operations such as `department_save`, `notification_publish`, and `announcement_save` are available to the broad group unless additional checks are added.

The Document Centre migration's `is_document_manager()` also treats `admin`, `hr`, `manager`, and `ceo` as document managers. The document policies then grant that group management access to all company documents and recipient rows.

**Risk:** This may be intended company policy, but it is a broad permission model. HR, Manager, and CEO currently share important powers in these areas. A compromised account in any of those roles can exercise the full permission set granted to the group.

**Required action:** Approve a role/permission matrix with operation-level permissions. Replace broad role-set checks with explicit permission checks for each action. Decide separately who may create departments, publish company-wide notifications, publish announcements, upload documents, change recipients, view drafts, and delete documents. Do not silently assume CEO has all Admin privileges.

### VSAS-SEC-003 — Avatar reads remain public
**Priority: High (privacy exposure; confirm business requirement)**  
**Evidence:** `20260906000000_security_hardening.sql` explicitly retains legacy public avatar reads for URL compatibility. `create-staff/index.ts` uses `getPublicUrl()` for avatar objects.

**Risk:** Anyone possessing a public avatar URL may be able to retrieve the image without being an authenticated VSAS user. Profile photographs are personal information even if they are not highly sensitive records.

**Required action:** Migrate from public URLs to private avatar storage and store object paths in profiles. Generate short-lived signed URLs only for authorized viewers. Plan for old `avatar_url` values, profile rendering, staff lists, and rollback. Do not flip the bucket to private until all consumers are updated and tested.

### VSAS-SEC-004 — Edge Function rate limiting is process-local
**Priority: High for production abuse resistance**  
**Evidence:** `supabase/functions/_shared/security/request-guard.ts` uses a module-level JavaScript `Map` for counters. The limiter is per running function instance and can reset when an instance is recycled or traffic is routed to another instance.

**Risk:** It is useful for local burst control but does not provide a reliable global or distributed rate limit. Attackers may exceed intended aggregate limits across instances.

**Required action:** Add a shared durable limiter at an appropriate gateway or database-backed layer. Use atomic counter updates, a defined window, TTL/cleanup, and limits keyed by user plus a carefully handled network signal. Do not blindly trust arbitrary client-supplied forwarding headers. Add separate policies for login, account creation, document downloads, AI, and other expensive operations.

### VSAS-SEC-005 — Supabase session may be persisted in localStorage
**Priority: High impact if XSS occurs; architecture hardening**  
**Evidence:** `js/supabase.js` stores the Supabase session in `localStorage` when Remember Me is enabled and in `sessionStorage` otherwise. `js/auth.js` sets the Remember Me flag and clears session state on logout.

**Risk:** Any successful same-origin script injection can read browser storage and potentially exfiltrate bearer tokens. This is not proof of an existing XSS exploit, but it increases the impact of one.

**Required action:** Prioritize eliminating unsafe DOM sinks and enforcing a strong CSP. Evaluate a backend-for-frontend/session architecture using Secure, HttpOnly, SameSite cookies if the hosting and application architecture can support it. Do not simply change Supabase storage behavior without designing refresh, redirects, logout, and multi-tab behavior.

### VSAS-SEC-006 — No deployable production HTTP security-header configuration found
**Priority: Medium–High**  
**Evidence:** The security documentation recommends CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy`, but the supplied repository contains no recognized host configuration applying the complete set. A security header appears in the Edge Function CORS response, which does not protect static HTML responses.

**Risk:** Browser protections may not be active on the actual website. A CSP written in documentation has no effect until the hosting layer sends it.

**Required action:** Confirm the production host and add its supported header configuration. Begin CSP in report-only mode, inventory every required script/style/connect/image/font origin, remove unnecessary inline script/style usage, then enforce. `frame-ancestors` must be delivered as an HTTP header. HSTS should only be enabled after HTTPS and domain/subdomain readiness are confirmed.

### VSAS-SEC-007 — Multiple DOM HTML injection sinks require context-by-context review
**Priority: Medium; no new exploitable XSS confirmed by this scan**  
**Evidence:** Static scan found 55 assignments to `.innerHTML` across first-party files, including `dashboard.html`, `js/notifications.js`, `js/announcements.js`, `js/document-center.js`, `js/workforce.js`, `js/profile.js`, and others. Several reviewed templates call `escapeHtml()`, but the scan did not establish that every interpolation is safe in its exact HTML/attribute/URL/CSS context.

**Risk:** A missed or incorrectly-contextualized escaping operation could enable stored or reflected XSS. `innerHTML` is not automatically vulnerable; the actual data source and context matter.

**Required action:** Build a sink/source inventory. Replace text-only templates with `textContent` and DOM node construction. For rich text, use a maintained sanitizer with a restrictive allowlist. Validate URL attributes separately. Add payload regression tests for announcements, notifications, profile values, documents, task descriptions, helpdesk messages, and AI output.

### VSAS-SEC-008 — Existing security smoke test currently fails
**Priority: Medium (verification pipeline reliability)**  
**Evidence:** Running `node tests/security-smoke.mjs` in the supplied project stops at an assertion expecting the phrase `Non-approved statuses are authoritative` in `20261224000000_document_centre_repair.sql`. That phrase is absent from the current migration text. The command exits with an assertion failure before completing the remaining assertions.

**Risk:** The security regression suite is not currently green. A stale assertion can block CI and prevents the rest of the smoke assertions from being evaluated in that run.

**Required action:** Correct the test to assert actual security behavior/SQL semantics, not a fragile comment phrase. Run the complete suite and add behavioral database tests. Do not edit the migration merely to insert a comment to satisfy a test.

### VSAS-SEC-009 — Project ZIP contains Git metadata and Supabase local-link artifacts
**Priority: Medium (repository hygiene / accidental disclosure)**  
**Evidence:** The ZIP includes `.git/` history and `supabase/.temp/` metadata, including a project reference, linked-project metadata, and a pooler connection URL containing a username/host. The inspected pooler URL did not contain a password. A current-tree scan did not find a literal private key, Resend key, or service-role key value.

**Risk:** Shipping `.git` exposes internal history and repository metadata. Local Supabase metadata can reveal project identifiers and infrastructure details. A basic scan is not a substitute for scanning every historical Git blob for secrets.

**Required action:** Exclude `.git/`, `.vscode/`, `supabase/.temp/`, local environment files, build artifacts, and test credentials from distribution packages. Run Gitleaks or TruffleHog against the full Git history. Rotate any real service-role, database, Resend, or other secret ever committed or shared.

### VSAS-SEC-010 — CORS and origin allowlist configuration need deployment alignment
**Priority: Medium (configuration correctness)**  
**Evidence:** `requestOriginAllowed()` reads `ALLOWED_ORIGINS` or `ALLOWED_ORIGIN` and rejects browser requests when an Origin header is present but no allowlist is configured. `_shared/cors.ts` sets the response's `Access-Control-Allow-Origin` from singular `ALLOWED_ORIGIN`, falling back to an older Render hostname. The validator supports a comma-separated list while the response header emits only one origin.

**Risk:** An incorrect or missing deployment secret can break legitimate browser requests. Multiple allowed origins may pass the request guard but not receive a matching CORS response. Origin checks are not authentication and should not be treated as a substitute for JWT/RLS.

**Required action:** Define one canonical origin configuration, validate exact origins, return the requesting origin only when it is in the allowlist, set `Vary: Origin`, and test preflight and actual responses from every production origin. Keep JWT verification and authorization mandatory.

### VSAS-SEC-011 — Auth redirect configuration in repository is local-development oriented
**Priority: Medium (live setting must be verified)**  
**Evidence:** `supabase/config.toml` contains `site_url = "http://localhost:5500"` and local redirect URLs. This may be correct for local development, but it is not a production allowlist.

**Risk:** If the production Auth URL and redirect allowlist are not separately configured correctly in the Supabase Dashboard, recovery/invitation flows may fail or allow unintended redirects.

**Required action:** Verify the live Supabase Auth Site URL and exact redirect allowlist. Include only approved HTTPS production domains and required local development URLs. Test password recovery, invite, confirmation, and callback flows.

### VSAS-SEC-012 — Workforce schema documentation and frontend table names diverge
**Priority: High (related to SEC-001)**  
**Evidence:** `SUPABASE_EXPANSION.md` lists generic table names such as `tasks`, `leave_requests`, `performance_reviews`, and `helpdesk_tickets`, while `js/workforce.js` uses `vsas_tasks`, `vsas_leave_requests`, `vsas_performance_reviews`, and `vsas_helpdesk_tickets`. The expansion document also describes the frontend as localStorage/mock-backed, while the current JavaScript makes Supabase calls.

**Risk:** The implementation, documentation, migrations, and live database may be out of sync. This can lead to missing policies, incomplete migration coverage, or incorrect assumptions about what is already production-backed.

**Required action:** Establish one canonical schema contract and update the migration chain, frontend, and documentation to match it. Never create production tables or policies based only on a stale design document.

## 5. Additional verification observations

- The service worker's current design avoids caching Supabase cross-origin requests and authenticated HTML pages. Preserve this property.
- The `manage-vsas` and `create-staff` functions have JWT verification enabled in the supplied config. Verify deployed function settings too.
- The browser-visible Supabase publishable key is expected for a browser client. It is not a service-role credential. Security depends on RLS, grants, and backend authorization.
- `create-staff` requires an Admin caller in its own authorization path and validates uploaded avatar MIME, size, and file signature. Its current temporary-password workflow should eventually be replaced with a one-time invitation/recovery flow.
- The Document Centre uses a private bucket in its migration and short-lived signed links in its frontend. This is a good foundation, but all manager role permissions and live Storage policies must be tested.
- The SQL migrations contain SECURITY DEFINER functions. Review every one for fixed `search_path`, fully qualified object references, least-privilege execution grants, and safe handling of `auth.uid()`.
- The package manifest has a security smoke-test script but no dedicated dependency audit script. A full lockfile audit is still required.

## 6. Overall conclusion

VSAS has a solid starting set of security controls, but the source package does not support a claim that the entire application is comprehensively secured. The workforce backend/RLS state is the immediate release blocker to resolve. Next, narrow operation-level permissions, privatize avatars with a migration plan, implement distributed abuse controls, harden browser execution and session exposure, repair the test suite, and verify the deployed Supabase/hosting configuration.

The next phase must be evidence-led: inspect the live schema and deployed configuration read-only, then implement additive changes in staging and prove each role's allowed and denied operations before production rollout.
