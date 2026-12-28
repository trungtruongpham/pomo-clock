-- 12-week goals, their checkpoints, and the evidence that completes each checkpoint.
--
-- Browser users can call Supabase directly, so every rule is enforced here. Signed-in
-- users may read their own rows and reword an active goal. Every other change goes
-- through the functions below, which raise stable codes such as 'goal_area_taken' as
-- the error message. app/actions/goal-actions.ts turns those codes into plain text.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.goals (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  area text not null check (area in ('work', 'life')),
  title text not null check (
    title = btrim(title, E' \t\r\n') and char_length(title) between 1 and 120
  ),
  reason text check (char_length(reason) between 1 and 500),
  start_date date not null,
  end_date date not null,
  status text default 'active' not null check (status in ('active', 'completed', 'ended')),
  closed_on date,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,

  -- 84 days, including the first
  constraint goals_length check (end_date = start_date + 83),
  constraint goals_closed_on check ((status = 'active') = (closed_on is null))
);

create unique index goals_one_active_per_area
  on public.goals(user_id, area) where status = 'active';
create index idx_goals_user_id on public.goals(user_id);

create table public.goal_checkpoints (
  id uuid default gen_random_uuid() primary key,
  goal_id uuid references public.goals(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete cascade not null,
  position smallint not null check (position between 1 and 5),
  title text not null check (
    title = btrim(title, E' \t\r\n') and char_length(title) between 1 and 120
  ),
  kind text not null check (kind in ('evidence', 'focus_hours')),
  due_date date not null,

  -- Evidence checkpoints
  required_count smallint,
  completed_at timestamp with time zone,

  -- Focus-hour checkpoints. The target is copied so that a deleted custom target
  -- still displays.
  required_minutes integer,
  target_id text,
  target_label text,
  target_icon text,
  target_color text,
  -- target_sessions holds one total per day. The baseline removes minutes saved before
  -- the goal existed, and the final value fixes the total when the goal closes, so two
  -- goals can never claim the same minutes.
  baseline_minutes numeric(10, 2),
  final_minutes numeric(10, 2),

  constraint goal_checkpoints_position unique (goal_id, position),
  -- The null checks matter: a check constraint passes when its result is null.
  constraint goal_checkpoints_kind_fields check (
    case kind
      when 'evidence' then
        required_count is not null and required_count between 1 and 50
        and num_nonnulls(
          required_minutes, target_id, target_label, target_icon, target_color,
          baseline_minutes, final_minutes
        ) = 0
      when 'focus_hours' then
        -- 120960 minutes is every minute of the 84 days
        required_minutes is not null and required_minutes between 1 and 120960
        and num_nulls(
          target_id, target_label, target_icon, target_color, baseline_minutes
        ) = 0
        and char_length(target_id) between 1 and 200
        and char_length(target_label) between 1 and 200
        and char_length(target_icon) between 1 and 200
        and char_length(target_color) between 1 and 200
        and num_nonnulls(required_count, completed_at) = 0
      else false
    end
  )
);

create index idx_goal_checkpoints_user_id on public.goal_checkpoints(user_id);

create table public.goal_evidence (
  id uuid default gen_random_uuid() primary key,
  checkpoint_id uuid references public.goal_checkpoints(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete cascade not null,
  kind text not null check (kind in ('file', 'link', 'note')),
  note text check (char_length(note) between 1 and 1000),
  url text check (url ~* '^https?://[^[:space:]]+$' and char_length(url) <= 2048),
  file_path text unique,
  file_name text check (char_length(file_name) between 1 and 255),
  file_type text,
  file_size bigint,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,

  constraint goal_evidence_kind_fields check (
    case kind
      when 'note' then
        note is not null
        and num_nonnulls(url, file_path, file_name, file_type, file_size) = 0
      when 'link' then
        url is not null
        and num_nonnulls(file_path, file_name, file_type, file_size) = 0
      when 'file' then
        url is null
        and num_nulls(file_path, file_name, file_type, file_size) = 0
      else false
    end
  )
);

create index idx_goal_evidence_checkpoint_id on public.goal_evidence(checkpoint_id);
create index idx_goal_evidence_user_id on public.goal_evidence(user_id);

create or replace function public.handle_goals_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

create trigger on_goals_updated
  before update on public.goals
  for each row
  execute function public.handle_goals_updated_at();

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

alter table public.goals enable row level security;
alter table public.goal_checkpoints enable row level security;
alter table public.goal_evidence enable row level security;

revoke all on public.goals, public.goal_checkpoints, public.goal_evidence
  from anon, authenticated;
grant select on public.goals, public.goal_checkpoints, public.goal_evidence
  to authenticated;
grant update (title, reason) on public.goals to authenticated;
grant update (title) on public.goal_checkpoints to authenticated;

create policy "Users can select their own goals"
  on public.goals for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can reword their own active goals"
  on public.goals for update to authenticated
  using ((select auth.uid()) = user_id and status = 'active')
  with check ((select auth.uid()) = user_id);

create policy "Users can select their own goal checkpoints"
  on public.goal_checkpoints for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can reword checkpoints of their own active goals"
  on public.goal_checkpoints for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.goals g
      where g.id = goal_id and g.status = 'active'
    )
  )
  with check ((select auth.uid()) = user_id);

create policy "Users can select their own goal evidence"
  on public.goal_evidence for select to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- File storage. Paths are {user_id}/{goal_id}/{random}.{extension}
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'goal-evidence',
  'goal-evidence',
  false,
  10485760, -- 10 MB
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
);

-- No update policy: a stored file is never replaced.
create policy "Users can upload their own goal evidence files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'goal-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can read their own goal evidence files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'goal-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete their own goal evidence files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'goal-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- Minutes that count towards each of the caller's focus-hour checkpoints.
create function public.goal_focus_minutes()
returns table (checkpoint_id uuid, minutes numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.id,
    case
      when g.status <> 'active' then c.final_minutes
      else greatest(
        0,
        coalesce((
          select sum(s.total_focus_minutes)
          from public.target_sessions s
          where s.user_id = c.user_id
            and s.target_id = c.target_id
            and s.session_date >= g.start_date
        ), 0) - c.baseline_minutes
      )
    end
  from public.goal_checkpoints c
  join public.goals g on g.id = c.goal_id
  where c.user_id = (select auth.uid())
    and c.kind = 'focus_hours';
$$;

-- Locks one of the caller's goals, so that two tabs changing it take turns, and checks
-- that it is still open. Only the functions below may call this.
create function public.lock_active_goal(p_goal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select g.status into v_status
  from public.goals g
  where g.id = p_goal_id and g.user_id = auth.uid()
  for update;

  if not found then
    raise exception 'goal_not_found';
  elsif v_status <> 'active' then
    raise exception 'goal_closed';
  end if;
end;
$$;

create function public.create_goal(
  p_area text,
  p_title text,
  p_reason text,
  p_start_date date,
  p_checkpoints jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_goal_id uuid;
  v_checkpoint jsonb;
  v_position integer;
  v_due_date date;
  v_target_id text;
begin
  if v_user_id is null then
    raise exception 'not_signed_in';
  end if;

  if p_start_date is null
    or abs(p_start_date - timezone('utc', now())::date) > 1 then
    raise exception 'invalid_date';
  end if;

  if jsonb_typeof(p_checkpoints) is distinct from 'array'
    or jsonb_array_length(p_checkpoints) not between 3 and 5 then
    raise exception 'invalid_checkpoint_count';
  end if;

  -- One creation at a time per user, so two tabs cannot both pass the checks below.
  perform pg_advisory_xact_lock(hashtextextended('create_goal:' || v_user_id, 0));

  if exists (
    select 1 from public.goals g
    where g.user_id = v_user_id and g.area = p_area and g.status = 'active'
  ) then
    raise exception 'goal_area_taken';
  end if;

  insert into public.goals (user_id, area, title, reason, start_date, end_date)
  values (
    v_user_id,
    p_area,
    btrim(p_title, E' \t\r\n'),
    nullif(btrim(p_reason, E' \t\r\n'), ''),
    p_start_date,
    p_start_date + 83
  )
  returning id into v_goal_id;

  for v_checkpoint, v_position in
    select value, ordinality from jsonb_array_elements(p_checkpoints) with ordinality
  loop
    v_due_date := (v_checkpoint ->> 'due_date')::date;
    if v_due_date is null
      or v_due_date not between p_start_date and p_start_date + 83 then
      raise exception 'invalid_due_date';
    end if;

    if v_checkpoint ->> 'kind' = 'focus_hours' then
      v_target_id := v_checkpoint ->> 'target_id';

      -- Also finds a target repeated in this request, because earlier checkpoints
      -- of the new goal are already saved.
      if exists (
        select 1
        from public.goal_checkpoints c
        join public.goals g on g.id = c.goal_id
        where c.user_id = v_user_id
          and c.target_id = v_target_id
          and g.status = 'active'
      ) then
        raise exception 'target_taken';
      end if;

      insert into public.goal_checkpoints (
        goal_id, user_id, position, title, kind, due_date, required_minutes,
        target_id, target_label, target_icon, target_color, baseline_minutes
      )
      values (
        v_goal_id,
        v_user_id,
        v_position,
        btrim(v_checkpoint ->> 'title', E' \t\r\n'),
        'focus_hours',
        v_due_date,
        (v_checkpoint ->> 'required_minutes')::integer,
        v_target_id,
        v_checkpoint ->> 'target_label',
        v_checkpoint ->> 'target_icon',
        v_checkpoint ->> 'target_color',
        coalesce((
          select sum(s.total_focus_minutes)
          from public.target_sessions s
          where s.user_id = v_user_id
            and s.target_id = v_target_id
            and s.session_date >= p_start_date
        ), 0)
      );
    else
      -- An unknown kind fails the table's own check.
      insert into public.goal_checkpoints (
        goal_id, user_id, position, title, kind, due_date, required_count
      )
      values (
        v_goal_id,
        v_user_id,
        v_position,
        btrim(v_checkpoint ->> 'title', E' \t\r\n'),
        v_checkpoint ->> 'kind',
        v_due_date,
        (v_checkpoint ->> 'required_count')::smallint
      );
    end if;
  end loop;

  return v_goal_id;
end;
$$;

create function public.add_goal_evidence(
  p_checkpoint_id uuid,
  p_kind text,
  p_note text default null,
  p_url text default null,
  p_file_path text default null,
  p_file_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_checkpoint public.goal_checkpoints;
  v_file_type text;
  v_file_size bigint;
  v_evidence_id uuid;
begin
  select * into v_checkpoint
  from public.goal_checkpoints c
  where c.id = p_checkpoint_id and c.user_id = v_user_id;
  if not found then
    raise exception 'checkpoint_not_found';
  end if;

  perform public.lock_active_goal(v_checkpoint.goal_id);

  if v_checkpoint.kind <> 'evidence' then
    raise exception 'checkpoint_tracks_hours';
  end if;

  if p_kind = 'file' then
    if p_file_path is null
      or not starts_with(p_file_path, v_user_id || '/' || v_checkpoint.goal_id || '/') then
      raise exception 'invalid_file';
    end if;

    -- Read from storage, because the caller could claim anything.
    select o.metadata ->> 'mimetype', (o.metadata ->> 'size')::bigint
    into v_file_type, v_file_size
    from storage.objects o
    where o.bucket_id = 'goal-evidence' and o.name = p_file_path;
    if not found then
      raise exception 'invalid_file';
    end if;

    if exists (select 1 from public.goal_evidence e where e.file_path = p_file_path) then
      raise exception 'file_already_added';
    end if;
  end if;

  insert into public.goal_evidence (
    checkpoint_id, user_id, kind, note, url, file_path, file_name, file_type, file_size
  )
  values (
    p_checkpoint_id,
    v_user_id,
    p_kind,
    nullif(btrim(p_note, E' \t\r\n'), ''),
    p_url,
    p_file_path,
    p_file_name,
    v_file_type,
    v_file_size
  )
  returning id into v_evidence_id;

  return v_evidence_id;
end;
$$;

create function public.delete_goal_evidence(p_evidence_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_evidence public.goal_evidence;
  v_goal_id uuid;
begin
  select * into v_evidence
  from public.goal_evidence e
  where e.id = p_evidence_id and e.user_id = auth.uid();
  if not found then
    raise exception 'evidence_not_found';
  end if;

  select c.goal_id into v_goal_id
  from public.goal_checkpoints c
  where c.id = v_evidence.checkpoint_id;

  perform public.lock_active_goal(v_goal_id);

  -- Deleting the record first would leave a file that nothing points to.
  if v_evidence.kind = 'file' and exists (
    select 1 from storage.objects o
    where o.bucket_id = 'goal-evidence' and o.name = v_evidence.file_path
  ) then
    raise exception 'file_still_stored';
  end if;

  delete from public.goal_evidence e where e.id = p_evidence_id;

  update public.goal_checkpoints c
  set completed_at = null
  where c.id = v_evidence.checkpoint_id
    and c.completed_at is not null
    and c.required_count > (
      select count(*) from public.goal_evidence e where e.checkpoint_id = c.id
    );
end;
$$;

create function public.set_checkpoint_completed(p_checkpoint_id uuid, p_completed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_checkpoint public.goal_checkpoints;
begin
  select * into v_checkpoint
  from public.goal_checkpoints c
  where c.id = p_checkpoint_id and c.user_id = auth.uid();
  if not found then
    raise exception 'checkpoint_not_found';
  end if;

  perform public.lock_active_goal(v_checkpoint.goal_id);

  if v_checkpoint.kind <> 'evidence' then
    raise exception 'checkpoint_tracks_hours';
  end if;

  if p_completed and v_checkpoint.required_count > (
    select count(*) from public.goal_evidence e where e.checkpoint_id = p_checkpoint_id
  ) then
    raise exception 'not_enough_evidence';
  end if;

  update public.goal_checkpoints c
  set completed_at = case when p_completed then coalesce(c.completed_at, now()) end
  where c.id = p_checkpoint_id;
end;
$$;

create function public.close_goal(p_goal_id uuid, p_status text, p_closed_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('completed', 'ended') then
    raise exception 'invalid_status';
  end if;

  if p_closed_on is null
    or abs(p_closed_on - timezone('utc', now())::date) > 1 then
    raise exception 'invalid_date';
  end if;

  perform public.lock_active_goal(p_goal_id);

  update public.goal_checkpoints c
  set final_minutes = m.minutes
  from public.goal_focus_minutes() m
  where c.goal_id = p_goal_id and m.checkpoint_id = c.id;

  -- Raising here also undoes the update above.
  if p_status = 'completed' and exists (
    select 1 from public.goal_checkpoints c
    where c.goal_id = p_goal_id
      and case c.kind
        when 'evidence' then c.completed_at is null
        else c.final_minutes < c.required_minutes
      end
  ) then
    raise exception 'checkpoints_incomplete';
  end if;

  update public.goals g
  set status = p_status, closed_on = p_closed_on
  where g.id = p_goal_id;
end;
$$;

create function public.delete_goal(p_goal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.goals g
  where g.id = p_goal_id and g.user_id = auth.uid()
  for update;
  if not found then
    raise exception 'goal_not_found';
  end if;

  -- Checks the goal's whole folder, so an upload whose record was never saved
  -- is not left behind either.
  if exists (
    select 1 from storage.objects o
    where o.bucket_id = 'goal-evidence'
      and starts_with(o.name, auth.uid() || '/' || p_goal_id || '/')
  ) then
    raise exception 'file_still_stored';
  end if;

  delete from public.goals g where g.id = p_goal_id;
end;
$$;

-- Supabase lets every role call new functions, so take that away first.
revoke execute on function
  public.goal_focus_minutes(),
  public.lock_active_goal(uuid),
  public.create_goal(text, text, text, date, jsonb),
  public.add_goal_evidence(uuid, text, text, text, text, text),
  public.delete_goal_evidence(uuid),
  public.set_checkpoint_completed(uuid, boolean),
  public.close_goal(uuid, text, date),
  public.delete_goal(uuid)
from public, anon, authenticated;

grant execute on function
  public.goal_focus_minutes(),
  public.create_goal(text, text, text, date, jsonb),
  public.add_goal_evidence(uuid, text, text, text, text, text),
  public.delete_goal_evidence(uuid),
  public.set_checkpoint_completed(uuid, boolean),
  public.close_goal(uuid, text, date),
  public.delete_goal(uuid)
to authenticated;
