-- Fresh database setup only: run this in the Supabase SQL Editor.
-- For a database created from the previous schema, run migrations/20261127_company_single_college.sql instead.
-- CREATE TABLE IF NOT EXISTS does not add columns to tables that already exist.
-- Email addresses and passwords are managed by Supabase Auth (auth.users).
-- The Express backend should create the Auth user first, then insert the matching profile.
-- Database record IDs are auto-incrementing numbers; Auth user IDs remain UUIDs.

create table if not exists public.colleges (
  id bigserial primary key,
  tpo_user_id uuid not null unique references auth.users (id) on delete cascade,
  college_code text not null unique
    check (college_code ~ '^[A-Z0-9_-]{2,20}$'),
  name text not null,
  tpo_name text not null,
  principal_name text not null,
  contact_number text not null,
  website text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.student_profiles (
  id bigserial primary key,
  auth_user_id uuid not null unique references auth.users (id) on delete cascade,
  college_id bigint not null references public.colleges (id) on delete restrict,
  name text not null,
  usn text not null,
  last_semester_cgpa numeric(4, 2) not null
    check (last_semester_cgpa between 0 and 10),
  tenth_percentage numeric(5, 2) not null
    check (tenth_percentage between 0 and 100),
  previous_qualification text not null
    check (previous_qualification in ('12th', 'diploma')),
  previous_score_type text not null
    check (previous_score_type in ('percentage', 'cgpa')),
  previous_score numeric(5, 2) not null
    check (previous_score >= 0),
  created_at timestamptz not null default now(),
  constraint student_previous_score_range check (
    (previous_score_type = 'cgpa' and previous_score <= 10)
    or (previous_score_type = 'percentage' and previous_score <= 100)
  )
);

create unique index if not exists student_profiles_college_usn_unique
  on public.student_profiles (college_id, upper(usn));

create table if not exists public.company_profiles (
  id bigserial primary key,
  auth_user_id uuid not null unique references auth.users (id) on delete cascade,
  college_id bigint not null references public.colleges (id) on delete restrict,
  name text not null,
  hr_name text not null,
  website text not null,
  contact_number text not null,
  created_at timestamptz not null default now()
);

create index if not exists company_profiles_college_id_idx
  on public.company_profiles (college_id);

-- Company-created placement opportunities are stored in the applications table.
create table if not exists public.applications (
  id bigserial primary key,
  company_id bigint not null references public.company_profiles (id) on delete cascade,
  position_name text not null,
  eligibility_year text not null
    check (eligibility_year in ('all_years', 'final_year', 'year_1', 'year_2', 'year_3', 'year_4')),
  number_of_positions integer not null check (number_of_positions > 0),
  description text not null,
  required_skills text,
  location text not null,
  employment_type text not null
    check (employment_type in ('full_time', 'internship', 'contract')),
  compensation text,
  application_deadline date not null,
  status text not null default 'active' check (status in ('active', 'closed')),
  created_at timestamptz not null default now()
);

create index if not exists applications_company_id_created_at_idx
  on public.applications (company_id, created_at desc);
create index if not exists applications_status_idx
  on public.applications (status);

create table if not exists public.placement_applications (
  id bigserial primary key,
  opportunity_id bigint not null references public.applications (id) on delete cascade,
  student_id bigint not null references public.student_profiles (id) on delete cascade,
  status text not null default 'applied'
    check (status in ('applied', 'shortlisted', 'selected', 'rejected')),
  offer_letter_status text not null default 'not_sent'
    check (offer_letter_status in ('not_sent', 'sending', 'sent', 'failed')),
  offer_letter_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint placement_applications_student_opportunity_unique
    unique (opportunity_id, student_id)
);

create index if not exists placement_applications_opportunity_idx
  on public.placement_applications (opportunity_id, created_at desc);
create index if not exists placement_applications_student_idx
  on public.placement_applications (student_id, created_at desc);

-- Keep direct browser access closed; the Express API will access these tables.
alter table public.colleges enable row level security;
alter table public.student_profiles enable row level security;
alter table public.company_profiles enable row level security;
alter table public.applications enable row level security;
alter table public.placement_applications enable row level security;
