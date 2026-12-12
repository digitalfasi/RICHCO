-- Fix: the admin-only metadata guard must apply to API callers (role 'authenticated'), not to trusted DB/service contexts (seeds, migrations).
create or replace function public.settings_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and not public.is_admin() and (new.is_public is distinct from old.is_public or new.status is distinct from old.status
      or new.description is distinct from old.description or new.staff_editable is distinct from old.staff_editable) then
    raise exception 'forbidden: only admins may change setting metadata' using errcode = '42501';
  end if;
  -- value validation by key convention
  if new.value is not null then
    if new.key ~ '_paise$' and not (jsonb_typeof(new.value) = 'number' and new.value::text ~ '^[0-9]+$') then
      raise exception 'invalid_setting: % must be a non-negative integer (paise)', new.key using errcode = '22023';
    elsif new.key ~ '_percent$' and not (jsonb_typeof(new.value) = 'number' and (new.value::text)::numeric between 0 and 100) then
      raise exception 'invalid_setting: % must be a number 0-100', new.key using errcode = '22023';
    elsif new.key ~ '_(days|hours|minutes)$' and not (jsonb_typeof(new.value) = 'number' and new.value::text ~ '^[0-9]+$') then
      raise exception 'invalid_setting: % must be a non-negative integer', new.key using errcode = '22023';
    elsif new.key in ('returns.enabled', 'tax.prices_include_tax') and jsonb_typeof(new.value) <> 'boolean' then
      raise exception 'invalid_setting: % must be true/false', new.key using errcode = '22023';
    elsif new.key !~ '(_paise|_percent|_days|_hours|_minutes)$' and new.key not in ('returns.enabled', 'tax.prices_include_tax')
          and (jsonb_typeof(new.value) <> 'string' or char_length(new.value #>> '{}') > 2000) then
      raise exception 'invalid_setting: % must be text up to 2000 chars', new.key using errcode = '22023';
    end if;
  end if;
  new.updated_at = now();
  new.updated_by = (select auth.uid());
  return new;
end $$;

