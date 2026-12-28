# Goals and evidence

A signed-in user can have one active work goal and one active life goal. Each lasts 84 days and has 3 to 5 checkpoints. A checkpoint is completed either by evidence the user adds, or by focus hours tracked on a target. The method behind this is in [quarterly-quests-summary.md](./quarterly-quests-summary.md).

## Rules

- Titles and the reason can be edited while a goal is active. Amounts, targets and due dates are fixed when it is created.
- **Evidence checkpoints** take files, links and notes. The user marks one complete once it has enough items. Deleting evidence reopens it if too little is left.
- **Focus-hour checkpoints** complete themselves. Hours come from `target_sessions`, minus anything saved before the goal was created. A target can count towards only one active goal.
- A late goal stays open until the user finishes or ends it. A closed goal is read-only, but can be deleted along with its files.
- Everything is private to its owner.

The database enforces these rules, because browser users can call Supabase directly. See [the migration](../supabase/migrations/20261227000000_create_goals.sql). One limit is that users can write their own `target_sessions` rows, so someone could give themselves extra focus hours.

## Status

[lib/goal-progress.ts](../lib/goal-progress.ts) is the only definition of progress and status. It compares how much is done with how much of the time has passed:

| Shortfall | Status |
|---|---|
| Up to 10 percentage points | On track |
| Above 10, up to 25 | Slightly behind |
| Above 25, or past the due date | Behind |

Evidence is expected in whole items, so a single certificate is not expected before its due date. A goal takes the status of its worst checkpoint and names it.

"Today" is always the user's local date, worked out in the browser. The server accepts it if it is within one day of the UTC date. Leaderboards still use UTC.

## Files

Files are in the private `goal-evidence` bucket, at `{user_id}/{goal_id}/{random}.{extension}`. The bucket accepts JPEG, PNG, WebP and PDF files up to 10 MB. The browser uploads them directly, because server actions accept only 1 MB. The app opens them with links that expire after 5 minutes.

Always delete files through the Storage API, never with SQL. SQL removes the record but leaves the file.

**Leftover files.** A lost connection can leave a file with no evidence record. This read-only query lists them:

```sql
select o.name, o.created_at
from storage.objects o
where o.bucket_id = 'goal-evidence'
  and o.created_at < now() - interval '1 day'
  and not exists (
    select 1 from public.goal_evidence e where e.file_path = o.name
  )
order by o.created_at;
```

**Deleted users.** Deleting a user in Supabase deletes their goals but not their files. Remove the `{user_id}` folder from the bucket as well. The query above also finds these files.

## Local setup

You need Docker running.

```bash
npx supabase start      # start, and apply all migrations
npx supabase db reset   # rebuild the local database from empty
npx supabase test db    # run the database rule tests
npm test                # run the unit tests
npx supabase stop
```

To use the local database, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to the values from `npx supabase status` when you run `npm run dev` or `npm run build`. Values set in the shell take priority over `.env.local`.

[supabase/roles.sql](../supabase/roles.sql) creates local copies of `profiles` and `pomodoro_sessions`, which have no migration in this repository. **Never use `db push --include-roles`**, because that would run this file on the live project.

In Supabase CLI 3, `db` and `migration` commands use the local database unless you add `--remote`.
