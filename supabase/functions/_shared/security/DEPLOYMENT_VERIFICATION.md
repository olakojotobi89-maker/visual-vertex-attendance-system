# VSAS Deployment and Verification Checklist

## Before any production change
- [ ] Confirm the exact production Supabase project and domain.
- [ ] Verify a restorable database backup.
- [ ] Export Storage bucket settings and Storage policies.
- [ ] Create staging test users for Admin, HR, Manager, CEO, Staff, and anonymous.
- [ ] Run the read-only SQL inventory and save results securely.
- [ ] Confirm the live schema matches the repository migrations.
- [ ] Approve the role permission matrix.
- [ ] Run a Git-history secret scan and rotate any exposed secret.
- [ ] Confirm no production secrets are present in frontend code or ZIP artifacts.

## Database verification
- [ ] Every table exposed through the Data API has deliberate grants.
- [ ] RLS is enabled on every sensitive table.
- [ ] RLS policies cover SELECT, INSERT, UPDATE, and DELETE explicitly.
- [ ] `WITH CHECK` prevents changing ownership or privileged fields.
- [ ] Staff identity derives from `auth.uid()`.
- [ ] Managers are scoped to approved departments/teams.
- [ ] Sensitive functions have reviewed SECURITY DEFINER/search_path/grants.
- [ ] Workforce state transitions are validated in trusted code.
- [ ] Audit tables cannot be modified by browser roles.

## Edge Function verification
- [ ] Platform JWT verification enabled for every privileged function.
- [ ] Function checks current active profile and exact permission for each action.
- [ ] No client-provided role is trusted.
- [ ] Service-role key exists only in server-side secrets.
- [ ] CORS exact-origin behavior and preflight verified.
- [ ] Shared rate limiter tested across multiple requests/instances.
- [ ] Body/file size and content validation tested.
- [ ] Safe errors and request correlation IDs verified.
- [ ] Invitation/recovery flow tested without emailing passwords.

## Browser and PWA verification
- [ ] DOM sink/source audit completed.
- [ ] XSS regression payloads remain inert in every rendered field.
- [ ] CSP report-only findings reviewed, then CSP enforced.
- [ ] Security headers verified on actual HTML responses using browser DevTools or `curl -I`.
- [ ] No authenticated HTML, Supabase API response, signed URL, or sensitive data is cached by service worker.
- [ ] Logout revokes session and clears user-scoped caches/channels.
- [ ] Account switching cannot reveal previous user's cached content.

## Role-based negative tests
For each row, test direct REST/Edge Function requests, not just hidden buttons:
- [ ] Anonymous cannot read private staff/document data.
- [ ] Staff cannot read or modify another staff member's private records.
- [ ] Staff cannot approve leave, publish content, or modify review scores.
- [ ] Manager cannot modify role/account status or access another department outside delegated scope.
- [ ] HR cannot perform Admin-only account security operations.
- [ ] CEO receives only explicitly approved permissions.
- [ ] Admin operations are audited and cannot bypass integrity constraints.
- [ ] Deactivated accounts lose access and active sessions are revoked as designed.
- [ ] Revoked document recipients cannot obtain a new signed URL.
- [ ] Old signed URLs expire within the approved short lifetime.

## Release gate
- [ ] All migrations applied to staging and reviewed.
- [ ] All tests pass in CI.
- [ ] No unresolved Critical/High issue without documented risk acceptance.
- [ ] Production rollback plan tested.
- [ ] Production change window approved.
- [ ] Post-deploy smoke tests and log monitoring completed.
