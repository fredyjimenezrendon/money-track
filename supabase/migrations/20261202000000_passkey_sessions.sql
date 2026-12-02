-- Let passkey sign-ins see the data.
-- Supabase rates a passkey session as aal1 and records it in the JWT as
-- amr: [{"method": "passkey", ...}]. A passkey is already two factors (the device
-- holding the key + the Face ID / Touch ID / passcode that unlocks it), so these
-- restrictive policies now accept: password + authenticator code (aal2) OR a passkey.
-- The app additionally rejects passkey assertions without the user-verification flag.

drop policy "expenses: require mfa" on public.expenses;
drop policy "inbound: require mfa" on public.inbound_emails;

create policy "expenses: require mfa or passkey" on public.expenses
  as restrictive for all to authenticated
  using (
    (select auth.jwt() ->> 'aal') = 'aal2'
    or (select coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) @> '[{"method": "passkey"}]'::jsonb
  )
  with check (
    (select auth.jwt() ->> 'aal') = 'aal2'
    or (select coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) @> '[{"method": "passkey"}]'::jsonb
  );

create policy "inbound: require mfa or passkey" on public.inbound_emails
  as restrictive for all to authenticated
  using (
    (select auth.jwt() ->> 'aal') = 'aal2'
    or (select coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) @> '[{"method": "passkey"}]'::jsonb
  )
  with check (
    (select auth.jwt() ->> 'aal') = 'aal2'
    or (select coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) @> '[{"method": "passkey"}]'::jsonb
  );
