# VSAS Workforce Expansion - Supabase Preparation

The workforce frontend uses mock data in `localStorage` only. Do not connect it to production data until the backend phase is approved.

## Required tables

- `tasks`: id uuid, title text, description text, assignee_id uuid, created_by uuid, priority text, status text, deadline date, submission_text text, created_at timestamptz
- `task_files`: id uuid, task_id uuid, file_name text, storage_path text, uploaded_by uuid, created_at timestamptz
- `task_reviews`: id uuid, task_id uuid, reviewer_id uuid, decision text, comment text, created_at timestamptz
- `announcement_reactions`: announcement_id uuid, profile_id uuid, reaction text, created_at timestamptz
- `announcement_comments`: id uuid, announcement_id uuid, profile_id uuid, body text, created_at timestamptz
- `announcement_reads`: announcement_id uuid, profile_id uuid, read_at timestamptz
- `leave_requests`: id uuid, profile_id uuid, leave_type text, start_date date, end_date date, description text, status text, reviewer_id uuid, reviewer_comment text, created_at timestamptz
- `leave_documents`: id uuid, leave_request_id uuid, file_name text, storage_path text
- `performance_reviews`: id uuid, profile_id uuid, reviewer_id uuid, period text, overall_score integer, feedback text, task_quality integer, deadlines integer, contribution integer, responsibility integer, created_at timestamptz
- `documents`: id uuid, name text, category text, visibility text, file_name text, storage_path text, uploaded_by uuid, created_at timestamptz
- `helpdesk_tickets`: id uuid, profile_id uuid, category text, description text, priority text, status text, resolution text, resolved_at timestamptz, created_at timestamptz
- `helpdesk_messages`: id uuid, ticket_id uuid, sender_id uuid, body text, created_at timestamptz
- `helpdesk_files`: id uuid, ticket_id uuid, file_name text, storage_path text, uploaded_by uuid
- `company_documents`: id uuid, title text, description text, category text, audience_type text, uploaded_by uuid, storage_path text, file_name text, mime_type text, is_confidential boolean, created_at timestamptz, updated_at timestamptz
- `company_document_audience`: id uuid, document_id uuid, audience_type text, profile_id uuid nullable, department text nullable, role text nullable

## Relationships

- All staff-owned records reference `profiles.id`.
- Tasks reference creator and assignee profiles.
- Leave, performance, document and ticket records reference `profiles.id`.
- Child files and conversations reference their parent task, leave request, document or ticket.

## Storage buckets

- `task-submissions` for task files.
- `leave-documents` for supporting leave documents.
- `company-documents` for policies, training, certificates and internship materials.
- `helpdesk-attachments` for support ticket attachments.
- `announcement-images` for optional announcement images.

## Operations

- Task create/list/update/review operations require server or RLS role checks.
- Leave operations require staff ownership for create/cancel and HR or authorised manager approval.
- Performance writes require Admin, HR, Manager or CEO authorisation.
- Document reads must filter by role and department visibility.
- Helpdesk tickets require owner read/write access; support staff require service or RLS authorisation.
- Existing notification writes remain separate from the announcement feed.

## Security

No production tables, RLS policies, credentials or authentication settings were changed. Frontend role hiding is UX only; future access must be enforced with RLS and Edge Functions.

## Document Centre backend requirements

The current Document Centre uses `localStorage` mock records. It is not a secure production repository.

Before enabling real uploads or downloads:

- Add `company_documents` and `company_document_audience` tables through an approved migration.
- Create private Supabase Storage buckets for company documents.
- Create signed or Edge Function download and preview endpoints; do not use public bucket URLs for confidential records.
- Enforce upload, update and delete operations server-side for authorised `admin` and `hr` roles, plus any explicitly approved CEO role.
- Enforce reads with RLS using `profiles.id`, role, department and `company_document_audience`.
- Reject direct preview/download requests unless the authenticated profile passes the same audience checks.
- Keep selected recipients, departments and roles in normalized audience rows rather than trusting browser metadata.
