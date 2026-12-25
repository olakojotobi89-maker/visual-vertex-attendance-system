# Proposed VSAS Role/Permission Matrix — Approval Required

This is a conservative starting proposal, not a statement of current company policy. Visual Vertex must approve it before code or RLS policies are changed. Use explicit permissions in backend code and database policies rather than relying on a broad role group.

| Capability | Admin | HR | Manager | CEO | Staff |
|---|---:|---:|---:|---:|---:|
| View own profile | Yes | Yes | Yes | Yes | Yes |
| Edit own approved contact fields | Yes | Yes | Yes | Yes | Yes |
| View all staff directory fields | Yes | Limited | Assigned department | Read-only summary | No / approved directory only |
| Create staff account | Yes | No by default | No by default | No by default | No |
| Change role / activate / deactivate account | Yes | No | No | No by default | No |
| Delete staff account | Yes, with safeguards | No | No | No | No |
| View attendance | All | All for HR duties | Assigned department | Summary / approved scope | Own |
| Correct attendance | Yes | Yes, audited | Assigned department, audited | No by default | No |
| Create/manage departments | Yes | No by default | No | No by default | No |
| Publish company-wide announcement | Yes | Yes, if approved | No by default | Yes, if approved | No |
| Publish company-wide notification | Yes | Yes, if approved | No by default | Yes, if approved | No |
| Create/assign tasks | Yes | Optional | Assigned department | No by default | No |
| Update own assigned task status/submission | No special override | No special override | Own assigned tasks only | Own assigned tasks only | Own assigned tasks only |
| Review task submissions | Yes | Optional | Assigned department | No by default | No |
| Submit leave request | Yes | Yes | Yes | Yes | Yes |
| Approve leave | Yes | HR | Assigned department only, if delegated | No by default | No |
| View performance reviews | All authorized | HR scope | Assigned department | Approved summary | Own published review only |
| Create performance review | Yes | Yes | Assigned department | No by default | No |
| Create helpdesk ticket | Yes | Yes | Yes | Yes | Yes |
| Manage helpdesk tickets | Yes | HR/support scope | Only if designated support | No by default | Own ticket only |
| Upload company documents | Yes | Yes | No by default | No by default | No |
| View confidential documents | Explicit grants only | Explicit grants only | Explicit grants only | Explicit grants only | Explicit grants only |
| Manage document recipients | Yes | Yes | No by default | No by default | No |
| Read own notifications | Yes | Yes | Yes | Yes | Yes |
| Read audit/security logs | Yes | HR-limited | No by default | Summary or explicit grant | No |
| Manage security settings | Yes | No | No | No by default | No |

## Rules that apply to every role
- Every permission is checked server-side and in the database where data access is involved.
- Staff ownership is derived from `auth.uid()` and the trusted profile row, never from an untrusted user ID supplied by the browser.
- A manager's scope is limited to explicitly assigned departments or teams.
- CEO is not automatically synonymous with Admin.
- HR receives only the personnel operations required for HR work.
- Sensitive operations require audit logging.
- Account deactivation and role changes take effect immediately or after a documented short session-revocation window.
- If no explicit permission exists, deny by default.

## Decisions Visual Vertex must confirm
1. Can HR publish company-wide announcements and notifications?
2. Can Managers publish company-wide communications, or only department communications?
3. Can Managers view all company documents, including unpublished/confidential documents, or only documents explicitly assigned to them?
4. Can CEO manage staff accounts or change roles, or should those remain Admin-only?
5. Which managers are allowed to approve leave and write performance reviews?
6. Should any staff directory fields be visible to all staff?
