begin;

alter table public.applications
  add column college_id bigint references public.colleges (id) on delete restrict;

update public.applications opportunity
set college_id = company.college_id
from public.company_profiles company
where company.id = opportunity.company_id;

do $$
begin
  if exists (
    select 1
    from public.applications
    where college_id is null
  ) then
    raise exception 'A placement opportunity has no company college to migrate.';
  end if;
end
$$;

alter table public.applications
  alter column college_id set not null;

create index if not exists applications_college_id_idx
  on public.applications (college_id);

alter table public.company_profiles
  drop constraint company_profiles_college_id_fkey;

drop index if exists public.company_profiles_college_id_idx;

alter table public.company_profiles
  drop column college_id;

commit;
