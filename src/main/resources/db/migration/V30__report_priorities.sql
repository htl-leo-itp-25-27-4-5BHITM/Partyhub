-- Report priorities (openspec change report-priorities): an admin's manual priority on pending reports and the
-- audit action for it. No rows are changed. The action check is dropped and recreated with the additional value
-- (PR note: DROP CONSTRAINT).
ALTER TABLE public.content_report ADD COLUMN priority_override character varying(16);
ALTER TABLE public.content_report ADD CONSTRAINT content_report_priority_check
    CHECK (priority_override IS NULL OR priority_override IN ('HIGH', 'NORMAL', 'LOW'));

ALTER TABLE public.admin_action DROP CONSTRAINT admin_action_action_check;
ALTER TABLE public.admin_action ADD CONSTRAINT admin_action_action_check CHECK (action IN (
    'SUSPEND_USER', 'CHANGE_SUSPENSION', 'LIFT_SUSPENSION', 'CANCEL_PARTY', 'DELETE_MEDIA',
    'START_REPORT_REVIEW', 'SET_REPORT_PRIORITY', 'RESOLVE_REPORTS'));
