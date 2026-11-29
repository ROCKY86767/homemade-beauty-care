-- Allow only authorized staff to read Contact Form submissions.
-- Public visitors retain INSERT-only access through the existing policy.
CREATE POLICY "Staff can view contact messages"
ON public.messages
FOR SELECT
TO authenticated
USING (public.has_staff_permission('contact-messages'));
