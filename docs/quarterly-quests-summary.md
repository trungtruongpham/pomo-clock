# Quarterly quests: video summary and ideas for PomoClock

Source: Ali Abdaal, [Achieving Your Goals Is Hard Until You Build Systems Like This](https://www.youtube.com/watch?v=rge7ggFAO88).
Written 27 December 2026 from the video's captions. The example quests shown on screen at 16:22 are not covered. Study results are as he reports them and have not been checked. He also promotes his own app, Superfocus, in the video.

## The method

Goals usually fail between intending and doing. The fix is fewer goals, a 12-week limit, and a short check every week.

### 1. Work in 90-day seasons

- In a study of 200 people with New Year's resolutions, 77% were still following through after one week and 19% after two years.
- Work expands to fill the time available, and effort rises as the finish gets closer.
- Twelve weeks is long enough for real progress and short enough to picture.

### 2. Choose one main quest for work and one for life

People plan for a future self with endless time and energy, so they take on too much. To find the one that matters, ask:

- If I could do only one thing in the next 90 days, what would it be?
- If everything else stayed the same, which change would have the most impact?
- What would make me proudest?
- What would make everything else easier or unnecessary?
- What deserves the first two hours of every workday?

### 3. Sort everything else

| Level | How many | What it means |
|---|---|---|
| Main quest | One for work, one for life | Comes before everything else |
| Side quest | Two or three each for work and life | Nice to have, and fine if it never happens |
| Maintenance | No limit given | Keep it ticking over without pushing |

### 4. Write each main quest in five parts

1. My main quest is to…
2. It is the most important thing in my work or life because…
3. In the next 90 days I will do A, B and C. Someone else should be able to check each one.
4. It excites me because… Look for "I want to", not "I should".
5. To make sure I finish, I will use a buddy, a tracker or reminders.

For example, "stop procrastinating" cannot be checked. "Two hours of logged focus time on three workdays a week" can.

### 5. Review every week

Spend about 30 seconds giving each quest a colour:

- **Green:** on track.
- **Yellow:** off track, but there is a plan.
- **Red:** badly off track, or there is no plan.

## What PomoClock already has

PomoClock records focus time well. It does not yet know what that time is for.

| The method needs | PomoClock today | Gap |
|---|---|---|
| Quests with a deadline | Targets such as Study or Coding, plus custom ones | Targets are categories, with no goal amount or end date |
| Main, side and maintenance levels | All targets are equal | No priority |
| Work and life split | None | Missing |
| Checkable commitments | Pomodoros and minutes saved per target, per day | Nothing to compare the totals with |
| A reason and a spark | A short description on custom targets | Missing |
| Weekly review | Dashboard with totals, streak, trends and a target filter | No on-track or off-track check |
| Buddy and reminders | Public leaderboard | No personal support or reminders |

## Suggested enhancements, in order

1. **Quests.** Add a 12-week quest with a level, a work or life side, the five written parts, and a focus-hours goal. Link one or more targets to it, so existing sessions count towards it.
2. **Quest on the timer screen.** Show the main quest first when choosing a target, with hours done and days left.
3. **Weekly review.** Ask for green, yellow or red. Suggest a colour by comparing hours done with time gone. Ask for one change on yellow or red.
4. **Time against priorities.** On the dashboard, show how focus time split between main quests, side quests, maintenance and unlinked targets.
5. **Focus notes.** After a pomodoro, offer one optional line on what got done.
6. **Quest picker.** Let people list every idea, then narrow it down with the five questions above.
7. **Buddy message and reminders.** Prepare a short progress message to copy, and remind people when a review is due.

The first three form a complete loop: choose, focus, check. They make a sensible first release.

## Things to know before building

- **Sessions are saved twice, without a link.** `pomodoro_sessions` has no target, and `target_sessions` holds one daily total per target. Quest hours can come from `target_sessions`, but focus notes need a record for each session.
- **Dates use UTC.** The app takes "today" from `toISOString()`. In Vietnam, a session before 7:00 am is saved under the previous day, which would put some sessions in the wrong review week.
- **Signed-out users have no saved history.** Quests need an account, or a version stored in the browser.
- **Tasks and milestones exist but no screen uses them.** Decide whether to reuse or remove them before adding a third way to track goals.
- **Some database setup is not in the repository.** The migrations do not create `pomodoro_sessions` or `profiles`, so check the live database before writing a new one.

## Open questions

1. Should quests replace targets, or sit above them as suggested here?
2. Should quest progress count focus hours only, or also results such as chapters written?
3. Should quests need an account?
