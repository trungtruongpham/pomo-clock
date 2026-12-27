begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------------------------------------------------------------------------
-- Helpers. Rolled back with everything else at the end.
-- ---------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'ann@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'ben@example.com');

create schema test;
grant usage on schema test to authenticated, anon;

create table test.ids (name text primary key, id uuid);
grant select, insert on test.ids to authenticated;

create function test.id(p_name text) returns uuid language sql stable
as $$ select id from test.ids where name = p_name $$;

create function test.today() returns date language sql stable
as $$ select timezone('utc', now())::date $$;

create function test.sign_in(p_name text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated',
    'sub', case p_name
      when 'ann' then '11111111-1111-1111-1111-111111111111'
      else '22222222-2222-2222-2222-222222222222'
    end
  )::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function test.evidence(p_count int default 1) returns jsonb language sql as $$
  select jsonb_build_object('kind', 'evidence', 'title', 'Proof',
    'due_date', test.today() + 83, 'required_count', p_count)
$$;

create function test.hours(p_target text, p_minutes int default 60) returns jsonb
language sql as $$
  select jsonb_build_object('kind', 'focus_hours', 'title', 'Hours',
    'due_date', test.today() + 83, 'required_minutes', p_minutes, 'target_id', p_target,
    'target_label', p_target, 'target_icon', 'Code', 'target_color', 'red')
$$;

create function test.create_goal(p_area text, variadic p_checkpoints jsonb[]) returns uuid
language sql as $$
  select public.create_goal(p_area, 'My goal', null, test.today(), to_jsonb(p_checkpoints))
$$;

create function test.checkpoint(p_goal text, p_position int) returns uuid
language sql stable as $$
  select id from public.goal_checkpoints
  where goal_id = test.id(p_goal) and position = p_position
$$;

create function test.minutes(p_goal text, p_position int) returns numeric
language sql stable as $$
  select minutes from public.goal_focus_minutes()
  where checkpoint_id = test.checkpoint(p_goal, p_position)
$$;

create function test.focus(p_target text, p_minutes numeric) returns void
language sql as $$
  insert into public.target_sessions (user_id, target_id, target_label, target_icon,
    target_color, completed_pomodoros, total_focus_minutes, session_date)
  values (auth.uid(), p_target, p_target, 'Code', 'red', 1, p_minutes, test.today())
  on conflict (user_id, target_id, session_date) do update
  set total_focus_minutes = target_sessions.total_focus_minutes + excluded.total_focus_minutes
$$;

-- ---------------------------------------------------------------------------
-- Creating
-- ---------------------------------------------------------------------------

select test.sign_in('ann');

select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence()) $$,
  'invalid_checkpoint_count', '2 checkpoints are refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.evidence(), test.evidence(), test.evidence(), test.evidence()) $$,
  'invalid_checkpoint_count', '6 checkpoints are refused');
select throws_ok($$ select public.create_goal('work', 'x', null, test.today(), null) $$,
  'invalid_checkpoint_count', 'Missing checkpoints are refused');
select throws_ok($$ select test.create_goal('work', test.hours('study'), test.hours('study'),
  test.evidence()) $$, 'target_taken', 'A target repeated in one goal is refused');
select throws_ok($$ select public.create_goal('work', 'x', null, test.today() - 2,
  jsonb_build_array(test.evidence(), test.evidence(), test.evidence())) $$,
  'invalid_date', 'A start date two days ago is refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.evidence() || jsonb_build_object('due_date', test.today() + 84)) $$,
  'invalid_due_date', 'A due date after the goal ends is refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.evidence() - 'due_date') $$, 'invalid_due_date', 'A missing due date is refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.evidence() - 'required_count') $$, '23514', null, 'A missing item count is refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.evidence(51)) $$, '23514', null, 'More than 50 items is refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.hours('study', 0)) $$, '23514', null, 'Zero focus minutes is refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.hours('study') - 'target_label') $$, '23514', null, 'A missing target name is refused');
select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.evidence() || '{"kind":"other"}') $$, '23514', null, 'An unknown kind is refused');
select throws_ok($$ select public.create_goal('work', '   ', null, test.today(),
  jsonb_build_array(test.evidence(), test.evidence(), test.evidence())) $$,
  '23514', null, 'A blank title is refused');
select is((select count(*) from public.goals), 0::bigint,
  'A refused goal leaves nothing behind');

-- 10 minutes before the goal exists
select test.focus('study', 10);
insert into test.ids select 'work', test.create_goal('work',
  test.hours('study', 60), test.evidence(2), test.evidence(1));
select is((select end_date - start_date from public.goals), 83, 'A goal lasts 84 days');
select is((select array_agg(position order by position)::int[] from public.goal_checkpoints),
  array[1, 2, 3], 'Checkpoints keep their order');

select throws_ok($$ select test.create_goal('work', test.evidence(), test.evidence(),
  test.evidence()) $$, 'goal_area_taken', 'A second active work goal is refused');
select throws_ok($$ select test.create_goal('life', test.hours('study'), test.evidence(),
  test.evidence()) $$, 'target_taken', 'A target used by an active goal is refused');
select lives_ok($$ insert into test.ids select 'life', test.create_goal('life',
  test.hours('coding'), test.evidence(), test.evidence(), test.evidence(), test.evidence()) $$,
  '5 checkpoints and a life goal alongside a work goal are accepted');

-- ---------------------------------------------------------------------------
-- Focus minutes
-- ---------------------------------------------------------------------------

select is(test.minutes('work', 1), 0::numeric, 'Minutes from before the goal do not count');
select test.focus('study', 25);
select is(test.minutes('work', 1), 25::numeric, 'Minutes after creation count');
select is(test.minutes('life', 1), 0::numeric, 'Another target does not count');

-- ---------------------------------------------------------------------------
-- Direct changes
-- ---------------------------------------------------------------------------

select throws_ok($$ insert into public.goals (user_id, area, title, start_date, end_date)
  values (auth.uid(), 'work', 'x', test.today(), test.today() + 83) $$,
  '42501', null, 'Goals cannot be inserted directly');
select throws_ok($$ insert into public.goal_checkpoints (goal_id, user_id, position, title,
  kind, due_date, required_count)
  values (test.id('work'), auth.uid(), 4, 'x', 'evidence', test.today(), 1) $$,
  '42501', null, 'Checkpoints cannot be inserted directly');
select throws_ok($$ insert into public.goal_evidence (checkpoint_id, user_id, kind, note)
  values (test.checkpoint('work', 2), auth.uid(), 'note', 'x') $$,
  '42501', null, 'Evidence cannot be inserted directly');
select throws_ok('delete from public.goals', '42501', null,
  'Goals cannot be deleted directly');
select throws_ok('delete from public.goal_checkpoints', '42501', null,
  'Checkpoints cannot be deleted directly');
select throws_ok('delete from public.goal_evidence', '42501', null,
  'Evidence cannot be deleted directly');
select throws_ok($$ update public.goals set status = 'completed' $$, '42501', null,
  'Goal status cannot be updated directly');
select throws_ok('update public.goals set end_date = end_date + 1', '42501', null,
  'The end date cannot be updated directly');
select throws_ok('update public.goal_checkpoints set completed_at = now()', '42501', null,
  'Completion cannot be updated directly');
select throws_ok('update public.goal_checkpoints set required_count = 1', '42501', null,
  'The amount cannot be updated directly');
select throws_ok('update public.goal_checkpoints set due_date = due_date + 1', '42501', null,
  'The due date cannot be updated directly');
select throws_ok($$ update public.goal_evidence set note = 'x' $$, '42501', null,
  'Evidence cannot be updated directly');
select throws_ok($$ select public.lock_active_goal(test.id('work')) $$, '42501', null,
  'The internal lock function cannot be called');
select lives_ok($$ update public.goals set title = 'Renamed', reason = 'Because'
  where id = test.id('work') $$, 'The title and reason can be updated');
select is((select title from public.goals where id = test.id('work')), 'Renamed',
  'The new title is saved');
select lives_ok($$ update public.goal_checkpoints set title = 'Exams'
  where id = test.checkpoint('work', 2) $$, 'A checkpoint title can be updated');

-- ---------------------------------------------------------------------------
-- Evidence and completion
-- ---------------------------------------------------------------------------

reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'goal-evidence', path, '{"mimetype": "image/png", "size": 1234}'::jsonb
from unnest(array[
  '11111111-1111-1111-1111-111111111111/' || test.id('work') || '/a.png',
  '11111111-1111-1111-1111-111111111111/' || test.id('life') || '/b.png',
  '22222222-2222-2222-2222-222222222222/' || test.id('work') || '/c.png'
]) path;
select test.sign_in('ann');

create function pg_temp.add_file(p_path text) returns uuid language sql as $$
  select public.add_goal_evidence(test.checkpoint('work', 2), 'file',
    p_file_path => p_path, p_file_name => 'exam.png')
$$;

select throws_ok($$ select public.set_checkpoint_completed(test.checkpoint('work', 2), true) $$,
  'not_enough_evidence', 'A checkpoint without evidence cannot be completed');
select throws_ok($$ select public.add_goal_evidence(test.checkpoint('work', 2), 'link',
  p_url => 'javascript:alert(1)') $$, '23514', null, 'javascript: links are refused');
select throws_ok($$ select public.add_goal_evidence(test.checkpoint('work', 2), 'link',
  p_url => E'javascript:alert(1)\nhttps://example.com') $$, '23514', null,
  'A script hidden before a real link is refused');
select throws_ok($$ select public.add_goal_evidence(test.checkpoint('work', 2), 'link') $$,
  '23514', null, 'A link without an address is refused');
select throws_ok($$ select public.add_goal_evidence(test.checkpoint('work', 2), 'note',
  p_note => '  ') $$, '23514', null, 'A blank note is refused');
select throws_ok($$ select public.add_goal_evidence(test.checkpoint('work', 1), 'note',
  p_note => 'x') $$, 'checkpoint_tracks_hours', 'Focus-hour checkpoints take no evidence');
select throws_ok($$ select public.set_checkpoint_completed(test.checkpoint('work', 1), true) $$,
  'checkpoint_tracks_hours', 'Focus-hour checkpoints cannot be completed by hand');
select throws_ok($$ select pg_temp.add_file(
  '11111111-1111-1111-1111-111111111111/' || test.id('life') || '/b.png') $$,
  'invalid_file', 'A file from another goal is refused');
select throws_ok($$ select pg_temp.add_file(
  '22222222-2222-2222-2222-222222222222/' || test.id('work') || '/c.png') $$,
  'invalid_file', 'A file from another user is refused');
select throws_ok($$ select pg_temp.add_file(
  '11111111-1111-1111-1111-111111111111/' || test.id('work') || '/none.png') $$,
  'invalid_file', 'A file that was never uploaded is refused');

select lives_ok($$ insert into test.ids select 'file', pg_temp.add_file(
  '11111111-1111-1111-1111-111111111111/' || test.id('work') || '/a.png') $$,
  'An uploaded file is accepted');
select results_eq('select file_type, file_size from public.goal_evidence',
  $$ values ('image/png'::text, 1234::bigint) $$, 'Type and size come from storage');
select throws_ok($$ select pg_temp.add_file(
  '11111111-1111-1111-1111-111111111111/' || test.id('work') || '/a.png') $$,
  'file_already_added', 'The same file cannot count twice');
select throws_ok($$ select public.set_checkpoint_completed(test.checkpoint('work', 2), true) $$,
  'not_enough_evidence', '1 of 2 items is not enough');
select lives_ok($$ insert into test.ids select 'link', public.add_goal_evidence(
  test.checkpoint('work', 2), 'link', p_url => 'https://example.com/a?b=c') $$,
  'A normal link is accepted');
select lives_ok($$ select public.set_checkpoint_completed(test.checkpoint('work', 2), true) $$,
  'Enough evidence allows completion');
select throws_ok($$ select public.delete_goal_evidence(test.id('file')) $$,
  'file_still_stored', 'Evidence cannot be deleted before its file');
select lives_ok($$ select public.delete_goal_evidence(test.id('link')) $$,
  'A link can be deleted');
select is((select completed_at from public.goal_checkpoints
  where id = test.checkpoint('work', 2)), null, 'Deleting evidence reopens the checkpoint');

-- ---------------------------------------------------------------------------
-- A second user, and nobody
-- ---------------------------------------------------------------------------

-- Save the ids first, because Ben cannot look them up.
insert into test.ids values
  ('hours checkpoint', test.checkpoint('work', 1)),
  ('evidence checkpoint', test.checkpoint('work', 2));
select test.sign_in('ben');

select is_empty('select * from public.goals', 'Ben cannot read goals');
select is_empty('select * from public.goal_checkpoints', 'Ben cannot read checkpoints');
select is_empty('select * from public.goal_evidence', 'Ben cannot read evidence');
select is_empty('select * from public.goal_focus_minutes()', 'Ben cannot read minutes');
select is_empty($$ select * from storage.objects where bucket_id = 'goal-evidence'
  and name like '1111%' $$, 'Ben cannot read files');
select is_empty($$ update public.goals set title = 'x' returning id $$,
  'Ben cannot rename goals');
select is_empty($$ update public.goal_checkpoints set title = 'x' returning id $$,
  'Ben cannot rename checkpoints');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('goal-evidence',
  '11111111-1111-1111-1111-111111111111/' || test.id('work') || '/x.png') $$,
  '42501', null, 'Ben cannot upload into Ann''s folder');
select throws_ok($$ select public.add_goal_evidence(test.id('evidence checkpoint'), 'note',
  p_note => 'x') $$, 'checkpoint_not_found', 'Ben cannot add evidence');
select throws_ok($$ select public.delete_goal_evidence(test.id('file')) $$,
  'evidence_not_found', 'Ben cannot delete evidence');
select throws_ok($$ select public.set_checkpoint_completed(test.id('evidence checkpoint'),
  false) $$, 'checkpoint_not_found', 'Ben cannot change completion');
select throws_ok($$ select public.close_goal(test.id('work'), 'ended', test.today()) $$,
  'goal_not_found', 'Ben cannot close goals');
select throws_ok($$ select public.delete_goal(test.id('work')) $$,
  'goal_not_found', 'Ben cannot delete goals');
select lives_ok($$ select test.create_goal('work', test.hours('study'), test.evidence(),
  test.evidence()) $$, 'Ann''s goals do not use up Ben''s slots or targets');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('role', 'anon', true);
select throws_ok('select * from public.goals', '42501', null,
  'Signed-out visitors cannot read goals');
select throws_ok($$ select public.goal_focus_minutes() $$, '42501', null,
  'Signed-out visitors cannot call functions');
select throws_ok($$ select public.create_goal('work', 'x', null, current_date, '[]') $$,
  '42501', null, 'Signed-out visitors cannot create goals');

-- ---------------------------------------------------------------------------
-- Closing and deleting
-- ---------------------------------------------------------------------------

select test.sign_in('ann');

select throws_ok($$ select public.close_goal(test.id('work'), 'active', test.today()) $$,
  'invalid_status', 'Closing needs a closed status');
select throws_ok($$ select public.close_goal(test.id('work'), 'completed', test.today()) $$,
  'checkpoints_incomplete', 'An unfinished goal cannot be completed');

-- Everything except the focus hours, which are at 25 of 60 minutes
select public.add_goal_evidence(test.checkpoint('work', 2), 'note', p_note => 'x');
select public.add_goal_evidence(test.checkpoint('work', 3), 'note', p_note => 'x');
select public.set_checkpoint_completed(test.checkpoint('work', 2), true);
select public.set_checkpoint_completed(test.checkpoint('work', 3), true);
select throws_ok($$ select public.close_goal(test.id('work'), 'completed', test.today()) $$,
  'checkpoints_incomplete', 'Missing focus hours also block completion');
select is((select final_minutes from public.goal_checkpoints
  where id = test.checkpoint('work', 1)), null, 'A refused close leaves no final minutes');

select test.focus('study', 35);
select lives_ok($$ select public.close_goal(test.id('work'), 'completed', test.today()) $$,
  'A finished goal can be completed');
select test.focus('study', 100);
select is(test.minutes('work', 1), 60::numeric, 'Minutes after closing do not count');

select throws_ok($$ select public.close_goal(test.id('work'), 'ended', test.today()) $$,
  'goal_closed', 'A closed goal cannot change status');
select throws_ok($$ select public.add_goal_evidence(test.checkpoint('work', 2), 'note',
  p_note => 'x') $$, 'goal_closed', 'A closed goal takes no evidence');
select throws_ok($$ select public.delete_goal_evidence(test.id('file')) $$,
  'goal_closed', 'A closed goal keeps its evidence');
select throws_ok($$ select public.set_checkpoint_completed(test.checkpoint('work', 2),
  false) $$, 'goal_closed', 'A closed goal keeps its completions');
select is_empty($$ update public.goals set title = 'x' where id = test.id('work')
  returning id $$, 'A closed goal cannot be renamed');
select is_empty($$ update public.goal_checkpoints set title = 'x'
  where goal_id = test.id('work') returning id $$, 'Its checkpoints cannot be renamed');

select lives_ok($$ insert into test.ids select 'next', test.create_goal('work',
  test.hours('study'), test.evidence(), test.evidence()) $$,
  'Closing frees the area and the target');
select is(test.minutes('next', 1), 0::numeric,
  'The next goal does not claim the closed goal''s minutes');
select lives_ok($$ select public.close_goal(test.id('next'), 'ended', test.today()) $$,
  'An unfinished goal can be ended');

select throws_ok($$ select public.delete_goal(test.id('work')) $$,
  'file_still_stored', 'A goal cannot be deleted before its files');
select throws_ok($$ select public.delete_goal(test.id('life')) $$,
  'file_still_stored', 'An upload without a record also blocks deletion');

reset role;
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'goal-evidence' and name like '1111%';
select test.sign_in('ann');
select lives_ok($$ select public.delete_goal(test.id('work')) $$,
  'A closed goal can be deleted once its files are gone');
select is_empty($$ select 1 from public.goal_checkpoints where goal_id = test.id('work') $$,
  'Deleting a goal deletes its checkpoints');

reset role;
select is((select public from storage.buckets where id = 'goal-evidence'), false,
  'The bucket is private');

select * from finish();
rollback;
