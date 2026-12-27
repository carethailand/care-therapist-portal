# Supabase setup — Portal project (Phase 0)

The steps to stand up **Project B — Therapist Portal**, in order. Each one is something you do in the Supabase dashboard or on GitHub. Nothing here touches the Binder except optional step 8, which only adds a tiny "ping" function.

**Time needed:** about 45 minutes, plus email sender setup (step 4).

---

## What we're building

| Piece | What it does |
|---|---|
| `therapists` | One record per therapist, from the day they're accepted. Its `id` is the shared **therapist_id** that every future module (exam, hours, leave, evaluations) attaches to. |
| `staff_roles` | Who is admin / HR / supervisor / senior / therapist. A person can hold several roles. Only admins can grant roles. |
| `journey_events` | The timeline. A stage change writes an entry here **automatically**, so the record builds itself. "My Journey" just displays it. |
| `app_modules` | The tab switches. A tab appears only when `enabled = true`. Admins can see switched-off tabs (marked *hidden*) to preview them first. |
| `keepalive()` | A harmless function the daily GitHub ping calls so the free project never pauses. |

**Who sees what (enforced by the database, not the app):**

| | Therapist | Senior | Supervisor | HR | Admin |
|---|---|---|---|---|---|
| Own record + timeline | read | read | read | read | read |
| Everyone's records + timelines | — | — *(trainees later, Phase 5)* | read | read | read |
| Add / edit therapist records | — | — | — | ✓ | ✓ |
| Add timeline entries | — | — | ✓ | ✓ | ✓ |
| Grant / remove roles | — | — | — | — | ✓ |
| Switch tabs on/off | — | — | — | — | ✓ |
| Delete a therapist record | nobody — leaving = status `exited` | | | | |

Someone whose status is `exited` loses all access automatically.

---

## Step 1 — Create the project

Supabase dashboard → **New project** (same organisation as the Binder; your free plan has room for this second project).

- **Name:** `care-therapist-portal`
- **Region:** Southeast Asia (Singapore) — same as the Binder
- **Database password:** generate a strong one and save it in your password manager. You won't need it day to day.
- **Security** section:
  - **Enable Data API:** ✅ on. The app talks to the database through it.
  - **Automatically expose new tables:** ⬜ **off.** A new table then stays closed until a migration grants access on purpose. That matters for the exam answer key (Phase 1), which must never be reachable from the browser. Our migrations already grant what they need, so they work with this off.
  - **Enable automatic RLS:** ✅ on. A second lock: any new table gets Row Level Security even if a migration forgets.

Also turn on **two-factor sign-in (MFA)** for your Supabase account (Account → Security). That one login opens both the Portal and the Binder.

## Step 2 — Run the database files

**SQL Editor → New query.** Paste each file, run it, then save the query using the name on its first line (`-- (keep) …`). Run them **in this order, once each:**

1. `supabase/migrations/20261116000100_identity_roles_journey.sql`
2. `supabase/migrations/20261116000200_app_modules.sql`
3. `supabase/migrations/20261116000300_keepalive.sql`

Then run the check: `supabase/checks/rls_check.sql`. **It should return no rows.** If any table is listed, stop and send me the result.

## Step 3 — Sign-in settings

**Authentication → Sign In / Providers:**
- **Allow new users to sign up: OFF.** This matters: only admins create logins. (The automatic login-to-record link relies on this.)
- Email provider: on. Confirm email: on.

**Authentication → URL Configuration:**
- **Site URL:** the Portal's GitHub Pages address (e.g. `https://<your-github-name>.github.io/care-therapist-portal/`)
- **Redirect URLs:** add that same address, plus `http://127.0.0.1:8766/` for local testing.

## Step 4 — Email sender (needed before therapists can reset passwords)

Supabase's built-in email **only sends to members of your Supabase team** and only a couple per hour. So therapists will *not* receive invite or "forgot password" emails until you connect your own sender.

- **Now (enough for Phase 0 testing):** skip this. You create logins by hand with a temporary password (step 5).
- **Before rollout to staff:** set up a free SMTP sender (e.g. Brevo or Resend free tier, using a CARE address) under **Authentication → Emails → SMTP Settings**, then raise **Rate Limits** to a sensible number. *Decision for you: which sender and which "from" address.*

## Step 5 — Make yourself the first admin

1. Open `supabase/setup/add_staff_member.sql`, paste it into the SQL Editor, and fill in your email, name, and roles: `array['admin','supervisor','therapist']`. Run it. **Don't save the filled-in copy to GitHub.**
2. **Authentication → Users → Add user → Create new user** with the *same* email, a temporary password, and **Auto Confirm User** ticked.
3. The login and the record link themselves automatically.

Add other test people the same way. They change their password from the **Password** button once signed in.

## Step 6 — Connect the app

**Project Settings → API** (or *Data API*): copy the **Project URL** and the **anon / publishable** key into `web/js/config.js`.

> Only the anon/publishable key goes in the app. **Never** the `service_role` / secret key — the repo is public.

## Step 7 — Test locally

Start the local preview (`portal-local` in `.claude/launch.json`, or `python3 -m http.server 8766 --directory web`) and open `http://127.0.0.1:8766/`. Sign in. You should see **My Journey** with "Entered stage: active" in the timeline, plus the other tabs marked *hidden* (because you're an admin).

## Step 8 — Keep-alive ping

1. Push the repo to GitHub (public is fine — UI and SQL only, no secrets).
2. Repo → **Settings → Secrets and variables → Actions → New repository secret**:
   - `PORTAL_SUPABASE_URL` and `PORTAL_SUPABASE_ANON_KEY`
3. **Actions → Keep Supabase awake → Run workflow** once to check it's green.

*Optional — keep the Binder awake too.* The Binder needs the same tiny function first. Run this in the **Binder's** SQL Editor (it reads no tables and no client data):

```sql
-- (keep) Binder – keep-alive ping
create or replace function public.keepalive() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;
revoke execute on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
```

Then add `BINDER_SUPABASE_URL` and `BINDER_SUPABASE_ANON_KEY` secrets. The Binder step is skipped until they exist.

> GitHub switches off scheduled workflows in a repo with no commits for 60 days and emails you first. If that happens, click **Enable workflow**. A free UptimeRobot check is a backup.

## Step 9 — Turn on GitHub Pages

Repo → **Settings → Pages → Source: GitHub Actions.** The deploy workflow publishes only the `web/` folder.

---

## Phase 0 decisions I've made (easy to change)

- **No build step.** Plain HTML + JavaScript modules, like the Binder, but split into files instead of one big `index.html`.
- **Admin tasks are SQL for now** (add person, change stage, flip a tab). An in-app staff screen comes later.
- **Therapists can't edit their own record yet.** Changes go through admin/HR.
- **Binder link is a stored ID** (`binder_user_id`), not a shared login.

## Open decisions that affect Phase 0

1. **One login across Portal + Binder?** *(Plan §10.3.)* I recommend **separate logins for now.** The projects are separate on purpose, and syncing logins would join them. `binder_user_id` lets the Portal deep-link to the Binder without that.
2. **Email sender** for invites and password resets (step 4).
3. **Senior role scope:** seniors see only their own record until the overlap module (Phase 5) defines which trainees they work with.

---

## Step 10 — Admin → Staff page (added 2026-11-16)

**a. Run** `supabase/migrations/20261116000400_staff_admin.sql` in the SQL Editor (same way as files 1–3). It lets HR give the plain *therapist* role and adds the "never leave the Portal without an admin" guard.

**b. Login helper (`supabase/functions/staff-admin/index.ts`).** ✅ Deployed by Claude on 2026-11-16, with Verify JWT off. The function checks the caller itself. Redeploy it after any change to the file: Dashboard → **Edge Functions → staff-admin → Code**, or ask Claude.

**c. After the Portal is on GitHub Pages:** add its address (e.g. `https://<name>.github.io`) to `ALLOWED_ORIGINS` at the top of the function and deploy again.

**Who can do what on the Staff page:**
- **Ranks:** each person has one rank (Applicant → Junior → Senior → QCD → Supervisor) plus, optionally, the office roles HR and/or Admin.
- **Admin:** everything, including ranks and office roles, and logins for anyone.
- **HR:** add/edit people, give or remove the *applicant* and *therapist* roles, and create/reset logins for applicants and therapists only. HR can't do this for seniors, QCD, supervisors, HR or admins, so HR can never sign in as someone with more access.
- Temporary passwords are shown once. The person must choose their own at first sign-in.

## Step 11 — Applicants and ABAT learners (added 2026-11-16)

Run in the SQL Editor, **one at a time, in this order**:
1. `supabase/migrations/20261116000600_applicant_abat_a.sql` on its own (adds the *applicant* role and the *Certified* step).
2. `supabase/migrations/20261116000610_applicant_abat_b.sql` (adds "Who is this?" (CARE / ABAT), lets HR manage applicants, opens My Journey and Training & Exam to applicants, and makes the automatic Applicant → Therapist switch at Probation).

The login helper already allows HR to create logins for applicants (redeployed by Claude, version 2).

**How it works on the Staff page:**
- **New CARE hire:** Who is this? = *CARE staff / new hire*, role *Applicant*, stage *Interview*. Move them along the stages. When they pass overlap session 8 and sign the contract, set the stage to **Probation**. They become a Therapist automatically.
- **ABAT learner:** Who is this? = *ABAT course only*. They're always Applicant only. Stage *Online course + exam* → **Certified** when they pass.
- Filter the list with **CARE staff / New hires / ABAT learners**.

## Step 12 — Training tab: ABAT Coursework (added 2026-11-16)

1. **Run** `supabase/migrations/20261116000700_training_abat.sql`, then `20261116000800_training_policies_attempts.sql` (policies to agree, all-modules rule, attempts + waiting days), in the SQL Editor (one file; Supabase may show the "destructive operations" warning because of `revoke`/`delete` inside the functions. That's expected; click **Run query**).
2. **Run** `supabase/checks/rls_check.sql` again. It must return **no rows**.
3. **ABAT content:** run *Portal training content / 1 ABAT / ABAT course setup – run once in Supabase.sql* (kept off GitHub), then in ⚙️ Admin → Training content → ABAT exam → **Import from file…** choose *ABAT Readiness Exam – Portal import file.json*.
4. In the Portal: **⚙️ Admin → Training content**:
   - **Course modules:** add each Canva / PDF / video link (shared as "anyone with the link can view").
   - **ABAT exam:** set the time limit and pass mark, then **Import from file…** (old `questions.json`) or **+ Add question**.
   - When it's ready, click **Show to staff** to switch the Training tab on.

**How it works**
- Applicants get a place on ABAT Coursework automatically when their stage is *Online course + exam*.
- Exam questions and answers are stored in the database's private area. The trainee's browser never receives the answers; marking happens on the server, with a server-side timer.
- Attempts and the waiting time between them are exam settings (ABAT: 2 attempts, 7 days apart). Trainees must agree to the course policies and tick every module first. An admin or supervisor can **Allow extra attempt** from the Trainees list.
- Each person gets a **finish-by date** when they start: ABAT course = **2 weeks for CARE new hires, 6 weeks for ABAT learners** (Course settings). Admins can change one person's date from the Trainees list (e.g. an approved extension); late people show as *Overdue*. The exam is part of that period: after the date, no new exam attempt can start until an admin extends the date.
- Canva modules are shown inside the Portal (no link on screen). To cut off a shared link, turn the public link off in Canva, make a new one, and paste it into the module.
- Questions and options are shuffled for every attempt. Trainees see pass / not pass, their score and a summary by domain (A–G), never which questions they got wrong. Admins, supervisors and QCD can open **Review** for any attempt: every question with their answer, the correct answer and ✓/✗ (Save as PDF possible). Needs file `20261116000900_exam_review.sql`.
- Passing gives a certificate (with a number) and a timeline entry. ABAT learners move to *Certified* automatically. CARE new hires: move them to *Role-play + orientation* yourself.

⚠️ The old Training portal repo (`therapist-onboarding-training`) is public and contains `questions.json` **with the answer key** and `trainees.json` with PINs. Make that repo private (GitHub → repo → Settings → Danger Zone → Change visibility) and consider refreshing the questions before using them here. Never put exam files in this repo.

## Step 13 — Leave & HR tab (added 2026-11-16)

1. **Run** `supabase/migrations/20261116001100_leave.sql`, then `supabase/checks/rls_check.sql` (no rows).
2. **Publish** the app (it reads the new employee no. / department fields, so run step 1 first).
3. In **⚙️ Admin → People**, fill in each person's **Employee no.** and **Section/department** (printed on the leave form).
4. In the **Leave & HR** tab → *Annual leave allowances*, set each person's **AL days** for the year (+ carry-over for the admin team, use-by date).
5. Switch the tab on for staff: Table Editor → `app_modules` → `leave` → `enabled = true` (or ask Claude to add a switch).

**Run also** `20261116001200_leave_session_arrangements.sql` (after 011).

**Who does what:** therapists request leave, list the sessions they'll miss, and see their balances; an **admin decides each missed session** (cancelled / covered by / make-up) with *Arrange sessions*; **HR approves or declines** (admins can too); an **admin ticks "Families notified"**. Days are counted by work week: **seniors, QCD and supervisors Monday–Friday** (5-day week), **juniors and admin staff Monday–Saturday**; Sundays never count, half days allowed, and people can correct the number (e.g. a scheduled Saturday). Sessions are recorded by **3-letter case code only** (e.g. ABC); the database refuses anything else. Each person's year can be saved as a PDF laid out like the paper form.

## Step 14 — CARE Connect (added 2026-11-16)

1. **Run** `supabase/migrations/20261116001300_care_connect.sql`, then `20261116001400_care_connect_more.sql`, then `20261116001500_care_connect_hidden_sender.sql`, then `supabase/checks/rls_check.sql` (no rows).
2. **Publish** the app.
3. Switch the tab on when ready: `update public.app_modules set enabled = true where key = 'connect';`

**How it works:** therapists send an *idea, concern, problem, question or thank-you* to the **Admin team** (admin + HR), the **Supervisor & QCD team**, or both. The page promises a reply within **5 working days**; the inbox flags messages waiting longer. The team can reply, add **internal notes** (never shown to the sender), set the status (*Received → Looking into it → Resolved*) and choose who looks after it.
**Recipients:** Admin team (admin + HR), Supervisor & QCD team, Senior team, or one person (only they see it; they can *Pass to the Admin team*). Problems always go to the Admin team. Messages to one person can be anonymous only if they're a thank-you.
**Kudos board:** a thank-you can ask Admin to post it; an admin approves (and may tidy the wording) under *Kudos waiting for the board*. All CARE staff see the board on CARE Connect and the latest three on Home.
**Anonymous:** the message has no sender, and nobody in the Portal (team, supervisors, admins) can see who sent it. The sender sees it, with replies, in *My messages* on any device: the link is kept in a locked private table the app can't read (SAFEGUARDS 12). Times are kept as the day only.

> **Honest limit:** someone opening the database directly (the project owner) could see the private sender link, and Supabase's own request logs (about a day) record who made each request. CARE's rule (SAFEGUARDS 12) is that nobody ever looks.

## Step 15 — Kudos stickers + milestone badges (added 2026-11-16)

1. **Run** `supabase/migrations/20261116001600_stickers_milestones.sql`, then `supabase/checks/rls_check.sql` (no rows).
2. **Publish** the app (run the SQL first: the new Portal sends a sticker with every message).

**Stickers:** a thank-you can carry one sticker (15 to choose from, in `web/assets/stickers/`, list in `web/js/stickers.js`). It shows on the message, in the admin's kudos queue, on the Kudos board and on the Home kudos card.
**Milestone badges** (`web/assets/milestones/`), unlocked by themselves for CARE staff (not applicants or ABAT learners):
- *Passed probation*: when the person's stage is **Therapist** (active).
- *1, 2, 3, 4, 5, 7, 10 years*: counted from the **Start date** on the People screen (stars = years; 3 = Hat trick, 5 = High five, 10 = Legend).
- *Longest-serving therapist*: the current therapist (Junior, Senior, QCD or Supervisor) with the earliest Start date; ties share it, and it passes on when someone leaves (`milestone_longest()`).
Home shows the latest year badge (it replaces the one before) plus Passed probation and Longest-serving; the Journey page shows the whole collection with unlock dates.
**Credit:** sticker and milestone art is from Vecteezy.com (free licence, credit required). The Portal shows "Stickers and milestone badges: Vecteezy.com" wherever they appear.

## Step 16 — Our Team page (added 2026-11-16)

1. **Run** `supabase/migrations/20261116001700_our_team.sql`, then `supabase/checks/rls_check.sql` (no rows).
2. **Publish** the app.
3. Switch the tab on when ready: `update public.app_modules set enabled = true where key = 'team';`

**What it shows:** current CARE staff (not applicants, ABAT learners or people who have left), grouped as *Admin & HR* (office staff without a clinical rank), *Supervisors*, *QCD*, *Senior therapists*, *Junior therapists*. Each card: photo (or initials), nickname and full name, rank and office badges, the latest year badge plus Passed probation / Longest-serving, a short "about me" (280 characters) and years at CARE. Only current CARE staff can open the tab.
**Editing:** each person taps *Edit my card* to add a photo and their line. The photo is cropped to a square and shrunk in the browser before upload (about 50 KB). Photos are stored privately in Supabase Storage (`team-photos`, 2 MB limit, JPG/PNG/WebP); staff see them through links that last an hour. SAFEGUARDS 13: staff photos only, never children.

## Step 17 — One Learning Hub tab (added 2026-11-16)

**Run** `supabase/migrations/20261116001800_merge_learning_tabs.sql`. Learning Hub, Resource Links and Journal Library (placeholders) become one tab, **Learning Hub**, with those as sections when it's built.

## Step 18 — ABAT Coursework page design (added 2026-11-16)

1. **Run** `supabase/migrations/20261116001900_abat_coursework.sql` (renames the course to *ABAT Coursework*, says "lessons" instead of "modules", adds an empty accreditation line).
2. **Publish** the app (run the SQL first: the new page reads the accreditation line).

The course page now has a header (name, summary, lessons and hours, finish-by date, progress bar, step path) and folding steps: the step you're on is open, the others closed. Lessons show a coloured domain letter (A–G) and a round tick. To show "Qualified by QABA" (or similar) under the course name, fill in **Accreditation line** in ⚙️ Admin → Training content → Course settings.

## Step 19 — Senior Therapist Training (added 2026-11-16)

1. **Run** `supabase/migrations/20261116002000_senior_training.sql`, then `supabase/checks/rls_check.sql` (no rows).
2. **Run** the private file *Portal training content › 2 Senior › Senior course setup – run once in Supabase.sql* (kept off GitHub). It adds the seven steps, ten videos and the 2026 practicum checklist, and switches the programme on.
3. **Publish** the app.

**How it works:** a supervisor taps *+ Recommend someone* (Junior therapists only) with a reason; an admin taps **Approve**. Trainees tick videos themselves (admin sends the links). Supervisors/QCD/admin log in-person hours (*Log a group session* or per person), record the written and oral exam results (score / full score + pass / not pass), and fill the practicum checklist (Prep 1–4, Clinic 1–4, technical skills) in the Portal; the checklist shows the pass rule as ticks. Trainees see pass / not pass + date for exams, and their practicum marks and comments. When the oral exam (the last step) is recorded as passed and every recorded step is passed, the place is completed and a certificate is issued; an admin then taps **Promote to Senior** (rank and badge change, timeline entry).

## Step 20 — Senior in-person chapters (added 2026-11-16)

**Run** `supabase/migrations/20261116002100_senior_chapters.sql` (after Step 19), then publish. The in-person training step lists the 14 chapters; when logging a session, the supervisor ticks the chapters covered. Trainees see each chapter ticked once covered; the Trainees table shows hours and chapters (e.g. 16 / 40 h · 6/14 chapters).

## Step 21 — Training groups, schedule and attendance (added 2026-11-16)

1. **Run** `supabase/migrations/20261116002200_training_groups.sql`, then `supabase/checks/rls_check.sql` (no rows).
2. **Publish** the app.

In **Training → Trainees**, programmes with in-person training (Senior) get a **People | Groups & schedule** switch.
- **Admins** create a group (name + people with an active place; one group per person), then **+ Plan session**: a training session (date, start time, hours, chapters, place, supervisor), an exam date (written / oral), or other. Sessions can be edited, cancelled or deleted.
- **Supervisors / QCD / admins** tap **Attendance** after a training session (everyone ticked by default); hours and chapters are logged for everyone who came. Saving again replaces that session's attendance.
- **Trainees** see *Next: date, time* in the course header, their group's schedule (upcoming + past, with *Attended*) in the in-person step, and planned exam dates on the exam steps.

## Step 22 — Chapter assignments (added 2026-11-16)

1. **Run** `supabase/migrations/20261116002300_training_assignments.sql`, then `supabase/checks/rls_check.sql` (no rows). It also creates the private file store `training-work` (10 MB per file; PDF, Word, JPG/PNG/WebP).
2. **Publish** the app.

- **Trainees:** the in-person training step lists the 14 chapter assignments, each *due 7 days after the session that covers it*. **Upload** (photos are shrunk first), **Open**, **Replace** until reviewed; they see *Submitted*, *Reviewed* or *Please redo* with the comment.
- **Supervisors / QCD / admins:** **To review (N)** in Trainees → People lists everything waiting; each trainee's **Open** panel has **Assignments** (all 14 chapters). Open the file, add a comment, mark **Reviewed** or **Please redo**.
- Files are private (only the trainee and the training team can open them, via links that last 10 minutes). "Close group" (next) exports and clears them.

## Step 23 — Close a training group (added 2026-11-16)

1. **Run** `supabase/migrations/20261116002400_training_group_close.sql`.
2. **Publish** the app.

When everyone in a group has finished (completed, not passed or withdrawn), **Groups & schedule** shows **Close group** instead of *+ Plan session*. It:
1. **Downloads one .zip**: `Summary.xlsx` (People, Sessions, Assignments, Practicum, About) + a folder per person with `Record.html` (prints to PDF) and their assignment files. Save it in CARE's Google Drive.
2. After you check the .zip, **Clear files and close group** deletes the uploaded files from the Portal (scores, hours, checklist marks and results stay) and marks the group *Closed*.

**Completed card:** a finished programme shows one card with its badge (S for Senior, Q for QCD), the completion date, **View certificate** and **Show steps**. Current Seniors and above see *Senior Therapist Training · Completed before the Portal* with the S badge automatically.

## Step 24 — New training badges + training completed before the Portal (added 2026-11-17)

1. **Run** `supabase/migrations/20261116002500_legacy_training.sql`.
2. **Publish** the app (run the SQL first: the People screen reads the new column).

Badges for completing training are now certificate-and-rosette badges: **silver** = Senior Therapist Training, **gold** = QCD Training, **prism** = Supervisor Training.
- Senior Therapist Training counts automatically for Senior therapists and above.
- QCD Training counts automatically for QCD staff. For **Supervisors**, an admin ticks **Completed before the Portal → QCD Training** on the People screen (only those who did it).
- Supervisor Training counts for Supervisors.

## Step 25 — Learning Hub: study log, leaves and your tree (added 2026-11-17)

1. **Run** `supabase/migrations/20261117002600_learning_hub.sql`. It adds the 26 topics and switches the **Learning Hub** tab on for CARE staff.
2. **Run** the private file `Portal training content/Learning Hub/Learning Hub links (setup).sql` (kept off GitHub: some links are Google Drive files). It adds the links from the old hub.
3. **Publish** the app.

How it works:
- Each person first **plants their seed**: 10 skill points placed across the 7 skills (a self-check, up to 4 in one skill).
- **Leaves** (worked out in the database, never by the page): 1 per reflection box written properly (15+ characters; up to 5 per log; only the first 2 logs a day), 1 per resource marked done with a one-line note (up to 3 a day), +5 when a supervisor / QCD / admin reviews a reflection. Supervisors / QCD / admin can also **Give** leaves (role-play, training…).
- **10 leaves = 1 skill point**, which the person puts into a skill. The tree grows with total skill points: Seedling 10 · Sprout 20 · Sapling 30 · Tree 40 · Grove 60 · Forest Guardian 100 (an animal can join).
- The **self-reflection skill wheel** (a self-check, used by supervisors to plan support and training) is private (the person + supervisors / QCD / admin). The **tree** shows on Our Team for everyone.
- Supervisors / QCD / admin: **Team** view (to review, give leaves, see wheels) and **Links** view (add / edit links).

## Step 26 — Learning Hub: one measurement topic (added 2026-11-17)

**Run** `supabase/migrations/20261117002700_learning_measurement_methods.sql`. A-01 and A-02 become one topic, "Measurement methods: continuous & discontinuous" (A-02's links and logs move to A-01; A-02 is hidden). The page works before or after you run it.

## Step 27 — Learning Hub: manage topics (added 2026-11-17)

1. **Run** `supabase/migrations/20261117002800_learning_topic_manage.sql` (after 027).
2. **Publish** the app. Run the SQL first: editing a topic saves its new description field.

Topics now show as **cards** in the 7 areas (each area has its own colour); tapping a card opens the topic's page (description, links, Done, "Log a study session on this topic"). Codes like A-01 are no longer shown.
Supervisors / QCD / admin: **Manage topics** (was "Links") → **+ Add topic** in any area, or tap a topic to rename it, move it to another area, add a short description, change its order, and add / edit / reorder / remove its links. **Remove topic** deletes an empty topic, or hides one that already has study logs (shown under "Hidden topics", where it can be shown again).

## Step 28 — Sign-in links to send on Slack (added 2026-11-17)

1. **Deploy** the updated `staff-admin` Edge Function (Verify JWT stays **OFF**). It adds a third action, `signin_link`.
2. In Supabase → **Authentication → Sign In / Providers → Email**, set **Email OTP Expiration** to `86400` (24 hours, the most allowed). Sign-in links last this long.
3. Check **Authentication → URL Configuration → Redirect URLs** includes `https://carethailand.github.io/care-therapist-portal/` (it should already).
4. **Publish** the app.

How to use: ⚙️ Admin → People → **🔗 Sign-in links** → tick people (everyone without a login is ticked) → **Make links** → **Copy Slack message** for each and paste it into that person's **direct message**. The link works once: they tap it, choose a password and are signed in. Someone who already has a login gets a "choose a new password" link (for forgotten passwords). HR can make links for applicants and junior therapists only; admins for everyone. No password is ever shown or sent.

## Step 29 — Choose badges for my team card (added 2026-11-17)

1. **Run** `supabase/migrations/20261117002900_team_badge_showcase.sql` (after 028).
2. **Publish** the app (it works before the SQL too: cards then show the usual badges).

**My Journey → My team card / My badges** (the one place to edit your card since P8k): edit photo and "about me", and tap up to 5 earned badges in **My badges**, in the order you want. Others see only those, plus "+N" for the rest. Badges not earned are never shown. If someone hasn't chosen, the card shows their latest year, probation, longest-serving and training badges (up to 5). Training badges (Senior / QCD / Supervisor) now show on team cards too.

**Update (P8l, function v5):** sign-in links now open the Portal itself (…/#signin=…) and the person taps **Continue**. The old links went to Supabase directly, and Slack's link preview "opened" them first, using them up. The secret part sits after "#", which previews never send. Expired or used links now say so clearly. Links made before this update won't work: make new ones.

## Step 30 — Learning Hub: CARE tools + old hub history (added 2026-11-17)

1. **Run** `supabase/migrations/20261117003000_learning_tools.sql` (after 029).
2. **Run** the private file `Portal training content/Learning Hub/Learning Hub history + tools (setup).sql`. It adds the CARE tools (Timesheet, ABA Binder, Handouts, Twinkl, Canva), the extra links from the old hub's Resources sheet, and the old history: 1 leaf per different resource each current staff member looked up, with those resources shown as Done. No reflection text is copied.
3. **Publish** the app.

CARE tools show as a row at the top of the Learning Hub (a swipeable strip on phones). Supervisors / QCD / admin edit them under **Manage topics → CARE tools** (name, optional link, optional note, icon). Handouts has no link yet: add it there when ready.

## Step 31 — SAFMEDS practice (added 2026-11-17)

1. **Run** `supabase/migrations/20261117003100_safmeds.sql` (after 030).
2. **Run** the private file `Portal training content/Learning Hub/SAFMEDS sets (setup).sql` (CARE's 8 sets, 78 cards).
3. **Publish** the app.

Learning Hub → **SAFMEDS**: tap a set → **Learn** (flip through, no timer) or **1-minute timing** (shuffled; say the answer, tap the card, mark Got it / Missed; Space / → / ← on a keyboard). The database saves the counts and decides leaves: 1 leaf for the first timing of the day; a set is **mastered** when its aim (default 30+ correct, 2 or fewer missed) is met on 3 different days, +5 leaves once per set. Each set shows the best score, aim dots (x of 3) and a chart of past timings. Supervisors / QCD / admin edit sets under **Manage topics → SAFMEDS sets** (name, aim, cards; Remove hides a set and keeps past timings).

**Also (P8n, no SQL):** Training → Trainees → Open a person → **Remove from this course** (admin, active places). The place is marked Withdrawn (kept for the record, hidden from the list); they can be assigned again later.

## Step 32 — Portal manager role + supervisors approve kudos (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003200_portal_manager_a.sql` **on its own** (adds the role name).
2. **Run** `supabase/migrations/20261118003210_portal_manager_b.sql`.
3. **Deploy** the updated `staff-admin` Edge Function (Portal managers can make logins and sign-in links). Verify JWT stays OFF.
4. **Publish** the app.

**Portal manager (GM)** is an office role: everything an Admin can do to run the Portal (People, logins, sign-in links, export, tabs, training content and approvals, promotions, Learning Hub, kudos), **except** leave details (requests, reasons, sessions, allowances, decisions) and the **Admin team inbox** in CARE Connect, which stay with Admin (and HR). Give yourself **Portal manager first**, save, then untick Admin (you can't remove your last control role). **Supervisors** can now approve kudos too.

## Step 33 — Slack notifications (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003300_slack_notifications.sql`.
2. In Slack, make an **incoming webhook** for each channel (see below), then paste the addresses into the private file `Portal people/Slack webhooks (setup).sql` and run it. It ends by posting a hello to each channel.

Channels: **#admin-leave** (new leave request, leave cancelled) · **#tx-to-admin** (CARE Connect to Admin, passed on to Admin, training place waiting for approval) · **#tx-to-sup** (CARE Connect to Supervisors & QCD, reflection / assignment to review) · **#tx-to-senior** (CARE Connect to Seniors) · **#kudos-approval** (kudos waiting). Messages say only what is waiting and from whom (never for anonymous messages), with a link: no message text, reasons or scores.

Making a webhook: Slack → **Tools & settings → Manage apps** (or api.slack.com/apps) → create an app "CARE Portal" for the CareThailand workspace → **Incoming Webhooks** → On → **Add New Webhook to Workspace** → pick the channel → copy the address. Repeat for each channel. Whoever adds the webhook must be in that channel (private channels); it keeps working after they leave. Keep the addresses private.

## Step 34 — QCD and Supervisor Training "Coming soon" (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003400_training_coming_soon.sql` (after 033; it is safe before or after the app is published).
2. **Publish** the app.

Training & Exam now shows **QCD Training (Therapist Liaison)** and **Supervisor Training (Case Manager / Supervisor)** to everyone at CARE, marked **Talk to Admin**: the steps and what each one needs, with no lessons yet and nobody can be assigned. People who already hold the rank see "Completed before the Portal" as before. Supervisor step details say "Talk to the Admin team for details" until Songg sends them. When a path is ready, its content is added and `coming_soon` is switched off.

**Also (P9a–c, no SQL):** the last journey stage is now **Thriving**; office-only staff see their role on Home instead of the journey track; Portal managers show a small **GM** tag on their photo instead of a badge; CARE Connect inboxes (My inbox · Admin · Supervisors · Seniors) are tabs.

**Also (P9e–f, no SQL):** a **new version popup**: after a push, anyone with the Portal open sees "A new version of the Portal is ready" with **Update now** / **Later** (checked when they come back to the Portal and every 10 minutes; never during an exam; Later = not asked again for that version). Training paths whose steps have no details yet (Supervisor) show just the step line, no step cards.

## Step 35 — Learning Hub for the admin team: admin skills + flower field (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003500_admin_learning_hub.sql` (after 034).
2. **Publish** the app.

**Who:** office-only staff (Admin / HR / Portal manager with **no** therapist rank) get the admin hub. Everyone with a clinical rank keeps the therapist hub. Someone who already planted a tree keeps it.

- **7 admin skills:** Scheduling & Coordination · Family Communication · Records & Privacy · Finance & Billing · Team & HR Support · Tools & Systems · Professionalism & Ethics, with 21 starter topics and a few links (Google Workspace and Slack help, PDPC Thailand).
- **Flower field** instead of a tree, same points and stages: Bud 10 (2 flowers, mix 2 kinds) · Bloom 20 (5, 3) · Flower patch 30 (10, 4) · Garden 40 (15, 5) · Meadow 60 (20, 6) · Flower Field Keeper 100 (28 flowers + one animal). Same 4 backgrounds and 9 animals; 10 kinds of flower (Vecteezy, non-AI).
- **Leaves:** study reflections and Done resources as before, plus **helping** (+1 each, at most 3 a day, automatic): replying to a CARE Connect message sent to Admin (once per message), answering a leave request.
- **Portal manager** reviews admin reflections (+5), gives admin staff leaves (e.g. help outside the Portal) and manages admin topics/links (Learning Hub → Manage topics → **Admin team topics**). Supervisors / QCD don't see the admin team in Team.
- SAFMEDS and CARE tools are hidden on the admin hub.

## Step 36 — Learning Hub: experience leaves by rank (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003600_learning_experience_leaves.sql` (after 035). Everyone who has already planted gets their bundle straight away.
2. **Publish** the app.

After the 10-point self-check, each person gets a one-time bundle of **experience leaves** for their clinical rank, to place in the skills they choose: Therapist 0 · Senior 100 · QCD 200 · Supervisor 300 (10 leaves = 1 skill point, so Senior starts at Sprout, QCD at Sapling, Supervisor at Tree). A promotion tops it up automatically (e.g. Senior → QCD +100); it is never taken back. Shown in Recent leaves as "Experience as …". The admin team (no clinical rank) gets none for now. The "Use your leaves" window now stays open so many points can be placed in one go.

**Also (P9h–j, no SQL):** flower field with layers, grass and bushes (Vecteezy 69962547); update popup also checks 4 s after opening, on returning to the window, and every 5 min (tap the version number to check now); plain topic cards (only the small area dot keeps its colour).

## Step 37 — Learning Hub: move points on your own skill wheel (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003700_learning_rebalance.sql` (after 036).
2. **Publish** the app.

Learning Hub → **Move points** (next to "Self-reflection skill wheel"): take points from one skill (−) and give them to another (+), then Save. The total stays the same, so the tree / flower field never shrinks. Only the person themselves can do this, any time; no history is kept.

## Step 38 — Learning Hub: leaves for years at CARE (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003800_learning_years_leaves.sql` (after 037). Everyone who has already planted gets theirs straight away.
2. **Publish** the app.

Every full year at CARE (from the **start date** in People) = **5 skill points (50 leaves)**, for everyone at CARE including the admin team, on top of the rank bundle (Senior 10 · QCD 20 · Supervisor 30 points). All past years count, so a Supervisor with 10 years starts in Grove and one with 12+ at Forest Guardian. Each work anniversary adds 50 more, picked up when the person next opens the Learning Hub (a 🎉 note shows). Never taken back; correcting a start date upwards tops it up. Shown in Recent leaves as "N years at CARE". The "Use your leaves" window offers 1 or 5 points a tap.

## Step 39 — New therapist onboarding path (added 2026-11-18)

1. **Run** `supabase/migrations/20261118003900_new_tx_onboarding.sql` (after 038).
2. **Publish** the app.

Training & Exam → **Trainees → New therapist onboarding** (first in the list). New therapists appear while their stage in People is Interview → Probation (CARE staff / new hire). **Open** a person to plan and record:

| Step | Admin / Portal manager plans | Recorded by | Rule |
|---|---|---|---|
| 1 Interview | date (+ interviewer) | — | — |
| 2 Online course | — | from the Training tab | ABAT passed (+ CARE Way when it's switched on) |
| 3 Orientation | date, place, who runs it | the person running it / sup / QCD / admin | Done |
| 4 Role-play (9 topics) | date + trainer (supervisor / QCD) per topic | the trainer: attended, signed off, % Independent (optional) | 80% flag for tracking; sign-off = attended |
| 5 Written exam (paper) | date, place, proctor | proctor / sup / QCD / admin: score of 130 | pass 80% (104) |
| 6 Field overlap 1–7 | date, trainer (any therapist, seniors listed first), case code | the trainer: signed off + short note | — |
| 6 Session 8 field evaluation | date, supervisor, case code | supervisor: average 0–4 + date reviewed | pass 3 or more |
| 7 Probation | evaluator (a supervisor, who also runs the review session), probation evaluation date (= probation end date in People), case code, review session date + time (P9r/P9s) | supervisor: Passed / Not yet | → Thriving |

When everything for a stage is done, the person's panel shows **Move to …** (admin confirms; it changes their stage in People as before). Trainers who aren't on the training team (e.g. seniors running overlaps) see **Onboarding sessions you lead** at the top of their Training tab. The trainee sees their path (dates, people, done / passed; never scores or notes) in Training & Exam, a "Next: …" card on Home and a link on My Journey. Checklists stay on paper. Case codes only (3 capital letters), never a name.

## Step 40 — Kudos "To everyone" + who it's for (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004000_kudos_to.sql` (after 039).
2. **Publish** the app (P9p).

When someone ticks **Ask Admin to post this on the Kudos board**, a new box asks **Who is this kudos for?** (optional, e.g. "Pao and Ploy"). Empty = the board says **To everyone at CARE** (a thank-you sent to one person still shows their name). The inbox it was sent to only decides who reviews it; it no longer shows on the board. In **Kudos waiting for the board**, the admin / supervisor can change "To …" as well as the wording. Kudos already posted to a team now say "To everyone at CARE".

Also in P9p (no SQL): Learning Hub → **How to earn leaves** (link under the leaves count, and a section at the bottom): how each way earns leaves, the daily limits and the stages, plus a line about "surprise leaves" (gifts from supervisors / Portal manager are kept a secret). Therapists see only the therapist ways (tree); office-only staff see only the admin ways (flower field: helping, Portal manager review). It only explains; the database still decides the leaves.

staff-admin **v6** deployed 2026-11-19: the Portal manager can create logins, reset passwords and make sign-in links, the same as an admin.

## Step 41 — One-tap planting + edit the wheel with − / + (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004100_learning_wheel_edit.sql` (after 040).
2. **Publish** the app (P9p).

- **Planting is one tap.** The tree / flower field starts at its first stage (Seedling / Bud) for everyone, with an empty wheel. The 10 starter skill points come as 100 welcome leaves, on top of promotion and years leaves. The old "place 10 points, max 4 each" screen is gone.
- **Edit my wheel** (button above the wheel, and "Use your skill points"): − / + one point at a time, then Save. New points cost 10 leaves each; points can also be moved between skills. The total never goes down, so the tree never shrinks. Replaces "Use your leaves" (1 or 5 a tap) and "Move points".
- Under the wheel: "You have N skill points left to use."
- Stages now start at 0: Seedling / Bud is the first stage, then Sprout 20 · Sapling 30 · Tree 40 · Grove 60 · Forest Guardian 100 (same for the flower field). People already in the hub are unchanged.

## Step 42 — New badges, first five (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004200_badges_round2.sql` (after 041).
2. **Publish** the app (P9q).

Five new badges unlock by themselves and appear in My Journey → badges (earned, plus the next level locked), and can be picked for the Our Team card (up to 5). If someone hasn't picked, they fill any free space on the card.

| Badge | Unlocks when | Who |
|---|---|---|
| ABAT passed | an ABAT place is marked passed | therapist ranks |
| SAFMEDS master | a SAFMEDS set is mastered | therapist ranks |
| Resources (9 levels) | Learning Hub resources done | everyone on the staff badge path |
| Reviewed logs (9 levels) | study logs reviewed | everyone on the staff badge path |
| Kudos given (9 levels) | thank-yous you SEND with your name, to a person or a team, on the board or not (Portal 043; history counts) | everyone on the staff badge path |

Levels: **silver 1 / 5 / 8 · gold 10 / 15 / 18 · holographic 20 / 25 / 30** (1, 2, 3 stars in each colour, plus the number; same silver / gold / holographic colours as the Senior, QCD and Supervisor Training badges; no colour words on screen). Other people only see the level reached (e.g. 10), never exact counts or what was studied. Still to come (waiting for art): Field evaluation passed, Helping hand, Newest therapist and the hand-given badges.

## Training tab: My training / My trainees (P9u, 2026-11-19, no SQL)

- **Supervisors, QCD, and seniors who lead onboarding sessions** get two tabs: **My training** (their own programmes, done-before-the-Portal and previews) and **My trainees** (sessions they lead + the Trainees panel for the training team). The page remembers the last tab on that device; the first time, it opens on My trainees if they have sessions to record.
- **Office-only staff** (admin, HR, Portal manager with no clinical rank): no clinical programme cards; they see only the trainees side (plus any programme they are actually enrolled in).
- **Therapists with no trainees**: one page, as before.
- Supervisors / QCD still see every trainee in every programme (unchanged).

## Step 43 — Kudos badge = kudos given (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004300_kudos_given_badge.sql` (after 042).
2. **Publish** the app (P9v).

The hand-with-heart badge now counts thank-yous a person **sends** (with their name). Anonymous thank-yous never count, so a badge can't give an anonymous sender away. A separate **Kudos received** badge comes later (art folder 16).

## Step 44 — Newest therapist badge (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004400_newest_therapist_badge.sql` (after 043).
2. **Publish** the app (P9w).

The current therapist (Junior, Senior, QCD or Supervisor) with the latest start date holds **Newest therapist** (blue rosette, baby feet with a gold star). It passes on by itself when someone newer becomes a therapist; trainees still in onboarding don't count. Shown on My Journey like Longest-serving (locked "Newest at CARE" when someone else holds it), and on the team card (with Longest-serving) unless the person picked other badges.

## Step 45 — Supervision tab, part 1: QCD sessions (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004500_supervision_qcd.sql` (after 044).
2. **Publish** the app (P9y). The tab stays **hidden** (admins see it marked HIDDEN to try it first). To switch it on for everyone, run:
   `update public.app_modules set enabled = true where key = 'supervision';`

- **QCD / supervisors** → Team: everyone (current therapists) with this year's QCD count, last total, and **Needs attention** (last 2 QCDs, any case, both below 2.5 → "PIP suggested"; a supervisor decides). Open a person → **Record a QCD session**: date, case code (3 letters), level (Junior / Senior-QCD / Supervisor), tap 0 · 1 · 2 · 3 · N/A per item, notes (strengths, previous goals, new goals). Totals = average of the section averages, worked out again in the database. Not on yourself.
- **Therapists** → My supervision: their own QCD sessions (read-only) with a small trend line.
- **Supervisors + admin / Portal manager** → Team → **Checklists** → QCD session → **Edit**: change wording, groups, levels, add / remove / reorder items and sections. Each save is a new version; recorded sessions keep the wording they were scored with.
- The checklist starts as the QCD master (Junior 22 items, Senior 43). The **Supervisor** level has no items yet (Chandni's list).
- HR doesn't see this tab. Scores and short text only (no files): about 1 MB a year for QCD sessions.

## Step 46 — Leave: ask to cancel approved leave (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004600_leave_cancel_request.sql` (after 045).
2. **Publish** the app (P9z).

- **Pending** request: the therapist cancels it straight away (as before).
- **Approved** leave that hasn't ended: the therapist taps **Ask to cancel** and gives a short reason. It shows "Cancel requested" (they can tap **Keep my leave** to withdraw). Slack admin-leave gets "Cancel request".
- **Admin / HR** see it in **Waiting for HR** (and the new **Cancel requests** filter): **Approve cancel** (leave cancelled, days back on the balance) or **Keep leave** (with a note the therapist sees).

## Step 47 — Supervision list by rank + names A–Z everywhere (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004700_supervision_people_rank.sql` (after 046).
2. **Publish** the app (P9z).

- Supervision → Team: supervisors are no longer listed (they don't get QCD sessions); the list is grouped **QCD → Senior → Junior**, names A–Z in each group. Supervisors have no "My supervision" view for now, and the QCD form's level choice is Junior or Senior / QCD.
- Names are sorted A–Z (by the name people see, ignoring capitals) on every page: People, Our Team, Leave, Training, onboarding, CARE Connect, Learning Hub team, Supervision.

## QCD results view (Q1, 2026-11-19, no SQL)

My supervision (and a person's window for QCD / supervisors) now shows: 4 numbers (latest total + change, year average, strongest area, area to work on), **total score over time** (dotted 2.5 line; sessions below 2.5 are hollow rings; tap a point for date / case / who), **score by section, each session** (stronger colour = higher, number always shown), **focus items** (items scored 0–1 in the latest session) and **goals** (strengths, previous goals, new goals), then the session list. Light and dark colours are set separately (text contrast ≥ 4.5).

## Step 48 — Live QCD observation + raw tallies (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004800_qcd_live_tallies.sql` (after 047).
2. **Publish** the app (Q1).

**Record a QCD session** now opens a full-screen live screen (made for tablet / laptop): sections on the left (All items · Recent · Not scored yet · each section with progress, total so far), items on the right in any order, with a search box.
- **Counted** items: tap ✓ correct / ✕ missed. The score works itself out from % correct (Junior 70% = 3, 50% = 2, 30% = 1; Senior / QCD 90 / 70 / 50%) once there are at least 3 chances ("too few yet" before). **Rated** items (Professionalism): tap 0–3 / N/A.
- Tap any score to set it **by hand** (dashed outline), or go back to the tally. **Undo** the last tap.
- Saved **on this device** as you go; if you leave, you can continue next time. **Review and save** shows every score, then strengths / goals.
- The raw tallies (correct / chances per item) are saved with the session for the year-end summary; recorded sessions keep their scores.
- Checklist editor: each item is **Counted ✓ / ✕** or **Rated 0–3**, and the score rule (minimum chances and the % for 1 / 2 / 3, per level) can be changed.

## Step 49 — QCD drafts kept in the Portal (added 2026-11-19)

1. **Run** `supabase/migrations/20261118004900_qcd_drafts.sql` (after 048).
2. **Publish** the app (Q2).

While scoring a live QCD, the draft is saved on the device **and** in the Portal (a moment after each tap), so you can start on one device and finish on another. The header shows 🔒 "Draft saved · only you can see it until you tap Save QCD". A draft is private to the person scoring (one per scorer per therapist) and is deleted when the QCD is saved; drafts older than 30 days are cleared. With no connection it says "Draft kept on this device only" (yellow) and sends it up when the connection is back.

## Step 50 — Yearly review, step 1: year-end self-reflection (added 2026-11-19)

1. **Run** `supabase/migrations/20261118005000_yearly_self_reflection.sql` (after 049).
2. **Publish** the app (Q3).

- **Everyone** (office staff too; HR can now open the Supervision tab) sees **Yearly review {year}** in My supervision → **Year-end reflection**: the CARE Year-End Reflection & Growth Review, 22 questions in 6 parts (Thai or English), one part at a time with a side list showing progress. It saves as they type (🔒 draft only they can see), then **Submit**. They can still change it after submitting.
- **Supervisors + admin / Portal manager** → Team → **Yearly review**: everyone grouped (Supervisors, QCD, Senior, Junior, Office team) A–Z with "submitted / draft / not started"; open a submitted one to read it. Drafts can't be opened. QCD don't see this list.
- The questions are a versioned form ('self') kept in the database; answers keep the version they were written with.

## Step 51 — Yearly review, step 2: admin evaluation (added 2026-11-19)

1. **Run** `supabase/migrations/20261118005100_yearly_admin_eval.sql` (after 050).
2. **Publish** the app (Q4).
3. In Supervision → Team → Yearly review → **Year-end tools** → **Who scores the admin sections**, check each section's owner (the SQL looks up Pao, Oat and Ploy by nickname; pick the right person if one is "Nobody yet").
4. Open **P'A** and **Chandni** → tick **No yearly review for this person**.

- **Admin evaluation**, twice a year (half 1 Jan–Jun, half 2 Jul–Dec; any time): Human Resources · Billing / Payroll · Scheduling, 0–3 or N/A per item (scale from the half-year admin sheet; Time late rule shown). Each section is scored **only by its owner**; the Portal manager can cover any section. Section average + **HR performance** = average of the three sections.
- **Attendance** for the half (AL / PL / SL / LWP / other, approved leave from Leave & HR, plus the AL allowance) is shown to Admin and HR for the discussion; it isn't scored.
- Team → Yearly review: each person shows reflection status + admin progress (half 1 x/3 · half 2 x/3); filter **Admin to score**. Open a person → **Reflection | Admin evaluation**.
- Who reads: supervisors + admin / Portal manager. The person sees scores only when the review is released (step 4). Office staff write a reflection but aren't evaluated here.

## Step 52 — Yearly review, step 3: clinical checklist with IOA (added 2026-11-19)

1. **Run** `supabase/migrations/20261118005200_yearly_clinical_ioa.sql` (after 051).
2. **Publish** the app (Q5).

- Open a person (Team → Yearly review) → **Clinical**. **Admin (e.g. Ploy) / Portal manager → Assign / change**: lead supervisor, second supervisor, and the mid-year / year-end review meeting dates (can be added later; the lead runs the meetings with an admin).
- **Lead and second** each score the yearly checklist on their own (17 items from the half-year supervisor sheet; Junior 10, Senior/QCD 17; 0–3 / N/A, plus strengths / areas to grow): Save draft, then **Submit my scores**. Neither sees the other's until they've submitted.
- **Compare and set the final** (the lead): lead | second | final per item, items that **differ** highlighted, **IOA %** (items scored the same ÷ items both scored). Agreed items are filled in; the lead taps the final for the rest and saves. If the second never scores (e.g. no clinic with the person), the lead can set the final from their own scores.
- Final = the clinical score (average of the section averages). Supervisors + admin see the final and IOA; the person sees it at release (step 4).
- For reference while scoring: the year's QCD sessions and the **QCD item summary** (all tallies added up, score from the data vs average of sessions).
- Team → **Checklists** → Yearly clinical → **Edit** (supervisors / admin): Chandni adds the supervisor items there (tick Supervisor). Supervisors are evaluated by Chandni as lead, no second.
- List: "Clinical: lead Boss ✓ · second Fon …" or "final 2.92 · IOA 80%"; filter **Clinical for me**.

## Step 53 — Yearly review, step 4: release + sign (added 2026-11-19)

1. **Run** `supabase/migrations/20261118005300_yearly_release_sign.sql` (after 052).
2. **Publish** the app (Q6).

- In the person's yearly review (Team → Yearly review → open a person), admin / Portal manager or the **lead supervisor** see "Shown to …" with **Show check-in** (was "mid-year") and **Show year-end** (and Hide, until the person signs). Use them in the review meeting.
- **Check-in shown** (the mid-year check-in meeting): the person sees their admin evaluation for half 1 and their QCD so far (My supervision → Yearly review → Check-in meeting → See details).
- **Year-end shown**: the person sees Clinical, HR performance (average of the halves) and the **Final score** (= average of the two), with every item in See details, then taps **I agree, sign** (optional comment). After signing it can't be hidden.
- The list shows "shown: mid ✓ · year-end ✓ · signed 15 Dec" per person. Office staff only see the reflection step.

## Step 54 — Year report + Close the year (added 2026-11-19)

Run `supabase/migrations/20261118005400_year_report_close.sql` after Step 53.

- **Year report:** one page per person: QCD charts, clinical checklist, admin evaluation, final score and signature. Open it from a person in Yearly review → **Year report**, then **Save as PDF** (the browser's print window → Save as PDF; it prints in light colours, one person per page).
  - Admin, supervisors and the Portal manager can open anyone's. QCD can't.
  - The person can open their own from **My supervision** once the year-end review is shown.
  - **All reports (PDF)** in Yearly review makes one PDF with everyone.
- **Close the year** (Admin or Portal manager, from 1 December): keeps one summary line per person (QCD average, clinical, HR performance, final, lead/second, signed date) and deletes that year's details (QCD sessions, clinical and admin scores, comments, reflections, assignments, old drafts). Type `CLOSE 2026` to confirm. **Save the PDFs first: it can't be undone.** Keep the PDFs in the CARE drive, never in GitHub.
- A closed year shows the summary table in Yearly review; each person sees their own summary line.

## Step 55 — Hand-given badges + Kudos received (added 2026-11-19)

Run `supabase/migrations/20261118005500_badge_gifts.sql` after Step 54, then publish the app (Q11).

- **Our Team → a person's card → 🎖️ Give a badge** (Supervisor, QCD, admin, Portal manager): School shadow, Supporter, Stimuli Master, Unshakable. Not to yourself; each badge once per person. Admin / Portal manager can **Take back**.
- Hand-given badges never show as locked; the person sees them once given (card + My Journey), and can pick them for their team card.
- **Kudos received** (THANKS badges, 1–30): thank-yous sent to you with the sender's name. Anonymous ones never count.

## Step 56 — Office badges: Scheduler + Centre manager (added 2026-11-20)

Run `supabase/migrations/20261118005600_admin_badges.sql` after Step 55, then publish the app (Q12).

- Two more hand-given badges in Our Team → Give a badge, **only for Admin / the Portal manager**: Scheduler and Centre manager. Supervisors and QCD only see the 4 clinical ones.
- Every hand-given badge now has a short meaning, shown when giving it, under it in My Journey, and when you point at it on a team card.
- School shadow, Supporter, Stimuli Master and Unshakable no longer have a ribbon (the picture says it); Kudos received keeps its THANKS ribbon with the count.

## Step 57 — Change a pending leave request (added 2026-11-20)

Run `supabase/migrations/20261118005700_leave_request_edit.sql` after Step 56, then publish the app (Q13).

- While a request is **waiting for HR**, the therapist sees **Edit** next to Cancel: they can change the type, dates, half day, days, reason and the sessions they'll miss. HR sees "✏️ Changed <date>" on it, and the admin-leave Slack channel gets a note (if Slack is set up).
- Once approved, changes go through **Ask to cancel** (Step 46) as before.

## Step 58 — The CARE board + red dot (added 2026-11-20)

Run `supabase/migrations/20261120005800_care_board.sql` after Step 57, then publish the app (Q14).

- CARE Connect now opens with the **CARE board**: badge news and kudos in one list (All / Badges / Kudos), newest first, with a "New" tag on anything since you last looked.
- Every new badge is news; count badges (Resources, Study logs, Kudos given, Kudos received) only at a new colour (1, 10, 20). Badges people already had when you run this are saved quietly, so the board starts fresh. Longest-serving and Newest aren't announced.
- All CARE staff can react ⭐ ❤️ 👍 🚀 🎉 (once each, tap again to undo). "Who reacted" shows the names.
- Below the board: a compact inbox (5 rows, then "Show all") and a folded **Share something** box: Idea, Concern, Question, Thank you. Problem is now part of Concern.
- Admin / Supervisors see a small "Kudos waiting for the board" bar when something needs posting.
- A **red dot** on the CARE Connect tab means something new on the board or in your inbox. Opening CARE Connect clears it.

## Step 59 — QCD counts in the final score + "Check-in meeting" (added 2026-11-20)

1. **Run** `supabase/migrations/20261120005900_final_score_qcd.sql` (after 054; it doesn't need 058).
2. **Publish** the app (Q15).

- **Final score = average of Clinical, HR performance and QCD average** (equal thirds). If a part is missing (e.g. no admin evaluation for half 1), it uses the parts there are.
- The mid-year meeting is now called the **Check-in meeting** everywhere: the lead + an admin look at the QCD so far and the admin evaluation (half 1). At the check-in, QCD is shown for the talk only.
- The year report, the person's year-end review and Close the year all use the new rule.

## Step 60 — Explorer and All set badges (added 2026-11-21)

1. **Run** `supabase/migrations/20261121006000_explorer_all_set.sql` (after 058).
2. **Publish** the app (Q18).

- **Explorer**: open every tab in your own menu at least once. The Portal keeps one tick per tab per person (first time only). Office staff only need the tabs they have. My Journey shows progress ("5 of 8 so far").
- **All set**: team card has a photo, an "about me" line and chosen badges.
- Both are for CARE staff (not applicants). New ones are announced on the CARE board; cards that were already "All set" are saved quietly.
- Art (Q19): Explorer = the explorer in the leaves (Vecteezy); All set = round ribbon badge from the "badge idea" pack with "ALL SET".

## Step 61 — Office badge "Assistant" + Explorer / All set on your card (added 2026-11-21)

1. **Run** `supabase/migrations/20261121006100_assistant_badge.sql` (after 060).
2. **Publish** the app (Q19).

- **Assistant** (the robot with the headset): hand-given office badge, like Scheduler and Centre manager. Only Admin / the Portal manager can give it (Our Team → 🎖️ Give a badge).
- Fix: Explorer and All set can now be chosen to show on your team card.

## Step 62 — Supervisor evaluation, part 1 (added 2026-11-23)

1. **Run** `supabase/migrations/20261123006200_supervisor_evaluation.sql` (after 061).
2. **Run** the private file `Supervisor evaluator (setup).sql` (kept outside GitHub). It names the one person who scores supervisors. Its last line should show exactly one name.
3. **Publish** the app (Q22, then Q23 for the Admin step).

- The checklist has 103 items in 9 weighted areas, rated 1–5 or N/A, with an optional detail note for each item. There's also a summary, previous goals and new goals.
- **Change the checklist** (Q96): Team → **Checklists** → Supervisor evaluation → **Edit**. Only the evaluator named in step 2 sees that button; no extra role is needed. The area weights must make 100%. Evaluations already started keep the old wording.
- Scores are worked out in the database. An area's average counts rated items only. The weights are shared again over the areas that were rated. Bands: below 2 Does not meet, 2 Developing, 3 Meets, 3.5 Exceeds, 4.5 Exceptional.
- The steps are: draft → finished → shared → signed.
- The evaluator uses **Supervision → Team → Supervisor evaluations** to start or continue an evaluation, then marks it **finished**. They can reopen it until it's shared.
- **Admin** (the Admin role itself, not just Portal manager) sees every finished evaluation in the same place. They set up the review meeting, **Print** it (with signature lines), and **Share** it with the supervisor. Admin or the evaluator can hide it again until it's signed.
- The supervisor uses **Supervision → My supervision → My evaluations** to read it once it's shared and sign it. Signing means "seen", not "agree".
- Other supervisors never see these. A draft is only seen by the evaluator. Evaluations aren't removed when a year is closed.
- Running 062 again is safe (e.g. after an update to it).

## Step 63 — Supervisor evaluation, part 2: due dates (added 2026-11-23)

1. **Run** `supabase/migrations/20261123006300_supervisor_eval_due.sql` (after 062).
2. **Run** the private file `Import 2026/2026 supervisor evaluation dates.sql` (kept outside GitHub). It adds evaluations done before the Portal. The last table shows each supervisor's next evaluation.
3. **Publish** the app (Q24).

- **Supervision → Team → Supervisor evaluations** shows each supervisor's next evaluation, its due date, and whether it's overdue, due soon (within 30 days) or on track. The title shows how many are overdue or due soon.
- The rule:
  - In the first year as a supervisor: a 6-month evaluation, then a 12-month one (counted from "supervisor since").
  - After that: one annual evaluation, 12 months after the last 12-month or annual evaluation. Supervisors have no mid-year check-in.
- What counts as done: evaluations marked finished in the Portal, plus "past evaluations" typed in for dates before the Portal (date and type only).
- Tap a supervisor's name to set **Supervisor since** and to add or remove past evaluations. The evaluator and Admin can do this.
- A new evaluation starts with the type that's due.

## Step 64 — Learning Hub for supervisors: 9 skills (added 2026-11-23)

1. **Run** `supabase/migrations/20261123006400_supervisor_learning_hub.sql` (after 063).
2. **Publish** the app (Q25).

- Supervisors get their own self-reflection skill wheel with the 9 areas of the supervisor evaluation: Professionalism & Ethics, Assessment & Planning, Behavior Assessment, Program Implementation, Therapist Coaching, Caregiver Collaboration, Data & Documentation, Leadership & Cases, and Admin & Compliance.
- They keep their tree and its stage, and they still study the therapist topics.
- Points already placed on the old 7 skills come back as "points to place again". The total stays the same, so the tree doesn't shrink, and placing them again costs no leaves. "Use your skill points" shows how many are ready.
- Anyone given the Supervisor role later is moved over the same way, automatically.
- Therapists and the admin team are unchanged.

## Step 65 — Leave: quarter days + Emergency leave (added 2026-11-24)

1. **Run** `supabase/migrations/20261124006500_leave_quarter_day.sql` (after 064).
2. **Publish** the app (Q26).

- Leave can now be a **quarter day** (0.25, about 2 hours), e.g. an afternoon doctor visit. In the leave form, "Part of the day?" offers Morning or Afternoon, as a ½ day or a ¼ day. Days can be typed in steps of 0.25.
- New Other-leave kind: **Emergency / natural disaster** (e.g. flooding), up to 7 days a year.
- The one-time 2026 leave import (private file) needs this step first.

## Step 66 — Leave: ask to change approved leave (added 2026-11-24)

1. **Run** `supabase/migrations/20261124006600_leave_change_request.sql` (after 065).
2. **Publish** the app (Q27).

- An approved leave that hasn't ended now has **Ask to change** next to **Ask to cancel**. The person edits it (type, dates, part of the day, days, reason, sessions) and sends the change to Admin / HR.
- Until Admin / HR decide, the leave stays approved exactly as it was. The person can **Withdraw change** while it's waiting.
- Admin / HR see the new details under **Team requests** (filter "Change / cancel requests"):
  - **Approve change:** the leave is updated. Sessions still on the list keep their cover or make-up, and new sessions need arranging. If the dates or sessions changed, "families notified" is cleared.
  - **Keep as it was:** nothing changes, and the person sees the note.
- Only one request at a time per leave: a change or a cancel. Slack's admin channel gets "Change request".

## Step 67 — CARE holidays + Special Sat (added 2026-11-24)

1. **Run** `supabase/migrations/20261124006700_care_holidays_special_sat.sql` (after 066). It loads the 2027 CARE holidays.
2. **Publish** the app (Q28).

- **CARE holidays:** shown on the Leave page for everyone. The leave form doesn't count them, and it says which days it skipped. Only Admin and the Portal manager can add or remove them. Add next year's when the calendar is ready.
- **Special Sat:** when a CARE holiday falls on a Saturday, Senior / QCD / Supervisor get one free day off of their choice in that same month (type **SS · Special Sat**). It doesn't use any other leave, Admin / HR approve it like other leave, and an unused one is lost at the end of the month. The database checks the rank, that it's one full day, that the month has a Saturday holiday, and that it isn't requested twice.
- **Reminder:** during that month, eligible people see "You have a Special Sat to use by …" on their **Home** page and **Leave** page until they request it.
- In 2027 the Saturday holidays are 2 Jan, 1 May and 23 Oct.

## Step 68 — Reports & Forms: incident reports (added 2026-11-25)

1. **Run** `supabase/migrations/20261125006800_incident_reports.sql` (after 067). It switches on the **Reports & Forms** tab (the old "Documents / Forms") for all CARE staff.
2. **Publish** the app (Q29).

- **Incident report** (for a therapist or a client), the paper form in the Portal: when / where / scheduled time, injury found before the session, a tap-to-mark **body map** (front, back, face), what it was (bite, bruise, …), what happened, who it was reported to and when, left work / came back, medical attention, measures taken, prevention, comments.
- **Privacy:** the child is a 3-letter case code only. No names, no photos, no files.
- **Steps:**
  1. **Draft:** only the writer sees it.
  2. **Sign and send:** the writer picks the **supervisor of that case** by hand.
  3. **Reviewed:** that supervisor adds a note.
  4. **Closed:** OM / HR close it.
- **Who sees a report:** the writer, the chosen supervisor, and Admin / HR (and the Portal manager). Other supervisors never do. "To sign" shows what's waiting for you.
- **Print** gives the report with lines for the employee's, supervisor's and OM / HR signatures. Slack's tx-to-admin gets "New incident report" with the case code only.

## Step 69 — Reports & Forms: intake report builder (added 2026-11-28)

1. **Run** `supabase/migrations/20261128006900_intake_report_builder.sql` (after 068).
2. **Run** the private import file **"Intake template content (069b import).sql"** from the *Portal people / intake* folder (never put it in GitHub). It loads the standard wording (English + Thai) and the lesson library. The last line shows how many rows it loaded.
3. **Publish** the app (Q31).
4. In **Reports & Forms → Intake reports → Edit template**, open **Recommendations: contact line** and replace "(CARE email)" with CARE's email (English and Thai).

- **Intake report builder:** a supervisor fills in the report in 6 steps (child details, background, skills and behaviours observed, treatment goals, possible lessons from the library, recommendations). Paragraphs are written from the blanks and can be edited. English or Thai.
- **Privacy:** the report is **never saved in the Portal**. It stays in the browser tab until the supervisor downloads **Word** or **PDF** (print → Save as PDF). **Save draft file** puts an unfinished report on the supervisor's own computer; **Open draft file** carries on.
- **Who:** Supervisors write reports. Supervisors + Admin edit the template (wording and lessons; lessons are hidden, never deleted).
- **Signature:** each supervisor sets their name, title, credentials and a signature picture under **My signature**. The picture is in the private `signatures` store: only that supervisor can see it (admins can only remove one).

## Step 70 — Intake report: diagnosis + further assessments (added 2026-11-28)

1. **Run** `supabase/migrations/20261128007000_intake_diagnosis_assessments.sql` (after 069 and the private 069b). The last lines list the 9 new wording rows.
2. **Publish** the app (Q32).

- **Background → Diagnosis:** "Has a diagnosis" (diagnoses one per line, diagnosed by, hospital / clinic, month and year; "Add another doctor" for more), "No formal diagnosis yet", or "Leave out". The sentence is written for you in English or Thai (a Thai year like 2565 also works).
- **Recommendations → Further assessments:** tick an assessment, then pick the test (e.g. IQ / cognitive test → WISC-V, printed as "IQ / cognitive test: WISC-V"). "Another test…" lets you type one. They print as bullets under "Further Assessment".
- **Edit template:** the list is under **Further assessments list**, one per line as `English | ไทย | test; test; test`. The diagnosis and assessment sentences are editable too.
- Still nothing about the child is saved in the Portal.

## Step 71 — Hide the IOA from the person being reviewed (added 2026-11-30)

1. **Run** `supabase/migrations/20261130007100_hide_ioa_from_person.sql` (after 070).
2. **Publish** the app (Q33). The year report no longer shows the IOA under Clinical, on screen or in Save as PDF.

- The IOA (how alike the lead and second supervisor scored) is for supervisors and Admin only. They still see it on the Clinical tab and in the team list.
- The person's own year report and kept year summary no longer include it at all.

## Step 72 — QABA certificate + certificate register (added 2026-11-30)

1. **Run** `supabase/migrations/20261130007200_qaba_certificate.sql` (after 071). The last lines show the course settings and how many certificates got their dates.
2. **Upload the signature** (private, never in GitHub): Supabase dashboard → **Storage** → bucket **cert-signature** → **Upload file**. Upload the signature PNG from the private "Portal people/signatures" folder, then rename it to exactly `signature.png`. To change it later, upload a new one with the same name.
3. **Publish** the app (Q35).
4. **⚙️ Admin → Training content → ABAT → Course settings:** type the printed name under "Certificate: signed by", check the role, hours (40), QABA provider no. and "QABA approved from" date, then **Save course settings**.

- The certificate now shows what QABA requires: name, CARE + QABA logos, course title, dates of attendance (start → finish), hours, provider name and QABA provider number, plus the signature.
- QABA logo and provider number appear only on certificates issued on or after "QABA approved from". Older certificates keep their number and old title, in the new layout.
- **Certificate register:** Training → My trainees → Certificate register (Admin, HR, supervisors). Every certificate, A–Z, including people who have left; search, View / reprint, Save as Excel. The Excel file has staff names: keep it in CARE's Google Drive, never GitHub.
- Certificates are kept even if a person's record is deleted (the delete is refused).

## Step 73 — Direct hours + ABAT supervision hours (added 2026-12-01)

1. **Run** `supabase/migrations/20261201007300_direct_hours_abat.sql` (after 072). The last lines list the 7 new tables, all with "RLS on" = true.
2. **Publish** the app (Q36).
3. **⚙️ Admin → Hours → ABAT track:** tick the qualified ABAT (BCBA) supervisors, add the people on the ABAT track (Candidate or Certified ABAT, and the date hours count from), then add each person's contracted supervisors.
4. **⚙️ Admin → Hours → Monthly upload:** pick the month, add Admin's **final** monthly hours sheet, check the preview, **Save**.

- **Privacy:** the sheet is read inside Admin's browser. Only each person's totals are saved: Therapy, Shadow, Clinic (= direct hours) and Supervision. No children's names, no sessions, no rates. The Portal refuses a file that only has the full data sheet (a column for children's names).
- **Direct hours** = Therapy + Shadow + Clinic. Office hours and other types (Overlap, QCD, Observe, Skill, Office billing) are ignored.
- **Uploading a month again replaces it.** To fix a mistake, fix the Excel and upload that month again. "Remove month" takes a month out completely.
- **Who sees what:** everyone sees their own hours on **My Journey** (badges at 100, 250, 500, 1,000 h …). Supervisors also see the Supervision hours they gave. Admin sees everyone's (Admin → Hours → Everyone); supervisors see their own and the therapists' (Supervision → Team → Direct hours). See Step 74. Admin adds **past years** as one total per person per year.
- **ABAT hours** (Supervision → My supervision → My ABAT hours): each month needs 20–140 direct hours (over 140 counts as 140; under 20 means the month doesn't count) and supervision of at least 5% of them. The person types their supervision (date, supervisor, hours); the supervisor named on it confirms or sends it back (My supervision → ABAT supervision to confirm). **Print for QABA log** gives every month and session with signature lines.

## Step 74 — Hours: who sees whose hours (added 2026-12-01)

1. **Run** `supabase/migrations/20261201007400_hours_who_sees.sql` (after 073). The last lines list 5 rules ending in "who can see".
2. **Publish** the app (Q37). This also fixes the error on **Admin → Hours → ABAT track** ("more than one relationship was found").

- **Admin** (and the Portal manager) see everyone's hours.
- **Supervisors** see their own hours and the therapists' hours, but not other supervisors'. They also always see the people they are contracted to supervise for ABAT.
- **Everyone else** sees only their own. **HR** no longer has Admin → Hours.

## Step 75 — Hours: QCD hours + supervisors' overlap / clinic (added 2026-12-01)

1. **Run** `supabase/migrations/20261201007500_hours_qcd_supervision.sql` (after 074). The last lines list 3 new columns.
2. **Publish** the app (Q38).
3. **Upload any month you already saved again** (Admin → Hours → Monthly upload), so the new rules are applied to it.

- **Therapists (Junior / Senior):** direct = Therapy + Shadow + Clinic. QCD and Overlap are not counted (that's their therapy with an extra person watching, already counted as therapy).
- **QCD:** direct = Therapy + Shadow + Clinic, plus a separate **QCD hours** line (quality checks they did).
- **Supervisors:** direct = Therapy + Shadow. Overlap and Clinic count as **Supervision**. Plus the separate **QCD hours** line.
- Observe and Office hours are not counted for anyone. The preview shows each person's rank and exactly what will be saved.
- **Fixed:** a person the Portal can't match (for example a part-time therapist with no Portal account) now starts on "Pick a person or Skip…". Choose **Skip (don't save)** and Save works. Save now always shows a message (saved, or why not).

## Step 76 — Hours tab switched on (added 2026-12-01)

1. **Run** `supabase/migrations/20261201007600_hours_tab_on.sql` (after 075). The last line shows the Hours tab with enabled = true.
2. **Publish** the app (Q39).

- **Hours tab → My hours** (applicant, therapist, senior, QCD, supervisor): direct hours total, by type, badges, by year, month by month, past years. Supervisors also see Supervision; QCDs and supervisors see QCD hours.
- **Hours tab → Team:** Admin and the Portal manager see everyone (and add past years); supervisors see their own and the therapists'. HR doesn't have the tab.
- **My Journey** now shows a small "Direct hours" card with a "See my hours" link.
- **Supervision** keeps ABAT hours, QCD and evaluations. Team → **ABAT hours** lists the people on the ABAT track.
- **⚙️ Admin → Hours** is now just **Monthly upload** and **ABAT track**.

## Step 77 — ABAT: QABA month check (group + live contact) (added 2026-12-02)

1. **Run** `supabase/migrations/20261202007700_abat_qaba_extras.sql` (after 076). The last lines show the two new columns, `format` and `mode`.
2. **Publish** the app (Q41).

- Each ABAT supervision line now says **Individual or Group** and **In person, Live video or Other**. Lines saved before this count as Individual + In person.
- A month is valid for QABA when: 20–140 direct hours (over 140 counts as 140), supervision at least 5% and confirmed, group supervision at most half, and at least one live contact (in person or live video) of 1 hour or more.
- **My ABAT hours** (and the team's ABAT months window) show a month summary with ticks and ‹ › to move between months. The printed QABA log has Type, Group h and Live 1 h+ columns.
- Hours tab: a supervisor's main number, badges and By year now count direct + supervision hours.

## Step 78 — ABAT course links locked (added 2026-12-03)

1. **Run** `supabase/migrations/20261203007800_abat_links_locked.sql` (after 077). The last lines list the columns the browser can read. `url` should **not** be in the list.
2. **Publish** the app (Q42).

- ABAT lesson links (Canva videos and any other links) open only for **Admin**, **supervisors** (for teaching) and **learners on ABAT Coursework that is still running** (not finished, finish date not passed).
- Everyone else still sees the lesson titles, with 🔒 **Assigned learners only** (preview) or 🔒 **Closed** (finished or finish date passed). An admin extension of the finish date opens the links again.
- The database no longer sends ABAT links to anyone else, so they can't be found by looking behind the page.
- Readings and policies (text inside the Portal) stay open. Other programmes are unchanged.
- **Canva:** anyone who already copied a link can still open it while the design is set to "Anyone with the link". The Portal can't change that.

## Step 79 — Hours badges (added 2026-12-04)

1. **Run** `supabase/migrations/20261204007900_hours_badges.sql` (after 078). The last lines list each person with hours: their field hours and highest hours badge (0 = none yet).
2. **Publish** the app (Q45).

- Field hours (Therapy + Shadow + Clinic; supervisors also count Supervision, same as the Hours tab) now earn real badges: **rosettes** at 100 (iron), 250 (bronze), 500 (silver), 750 (gold), then **wings** every 1,000 hours up to 10,000 (Teal, Emerald, Platinum, Sky, Diamond, Amethyst, Royal purple, Ruby, Crimson, Radiant). Each 1,000 hours one more star lights up and the wings grow.
- **My Journey → My badges** shows every hours badge earned, plus the next one (locked). The **Hours tab** shows them too.
- **Edit my card** offers only your highest hours badge. Once it's on your card it moves up by itself.
- **CARE board** announces the first rosette (100 h) and every new pair of wings. Hours badges people already had on the day this ran are saved quietly (no news).
- The database only shares each person's highest hours badge, never their actual hours.

## Step 80 — Team pet: database + private art store (added 2026-12-06)

1. **Run** `supabase/migrations/20261206008000_team_pet.sql` (after 079). The last lines list the pet, its 4 tricks, the 8 room gifts, when hearts were last counted, and the art store (it must say **private**).
2. **Upload the pet art** in the dashboard: Storage → `pet-art`. Make three folders and upload these 14 files with exactly these names (they come from CARE's private "Pet art" folder, never from the repo: SAFEGUARDS 15):
   - `cat/` → `cat.json` (the cat's poses), `tricks.json` (the trick poses)
   - `scene/` → `garden-hot.jpg`, `garden-rainy.jpg`, `garden-cool.jpg`, `room.jpg`
   - `gifts/` → `room_books.png`, `room_frame.png`, `room_bluevase.png`, `room_smallvase.png`, `room_pilea.png`, `room_pillow.png`, `room_plant.png`, `room_rug.png`
3. **Publish** the app (Q49). The pet sits in CARE Connect next to the CARE board (side by side on a computer, a "Board | Pet" switch on a phone). If a file is missing, the pet box says the pictures aren't in the art store yet.

- **Sky and seasons follow the Thailand clock:** morning, afternoon, evening, night; hot (Mar–May), rainy (Jun–Oct, some afternoons it rains), cool (Nov–Feb). At night or in the rain the pet stays inside by the fire.
- **Phones:** a still picture; it moves only after a tap, a treat or a trick.
- **By itself (Q101, no SQL):** on computers the pet also does a trick alone every 3 to 5 minutes (the first after about a minute), only tricks the team has already taught, never at night. For a room trick it pops inside while someone is looking at the room.

- **Who sees it:** everyone signed in. **Who controls it:** Admin + Portal manager (name the pet, put room gifts out or away, bath time, prices).
- **Hearts:** a posted kudos gives the sender 2 and the person it's for 1 (named and anonymous kudos). They arrive once a week, each Monday (Thailand time), counting kudos from the week this step was first run. Only your own total is stored and only you can see it.
- **Spending:** room gifts (Small 3, Medium 8, Big 15; each given once; the giver's name shows only if they tick it), tricks (30 hearts each, the team chips in, no names), treats (free since Step 90; 2 a day for the whole team, no name).

## Step 81 — Team pet: 3 starter hearts + catch-up for older kudos (added 2026-12-06)

1. **Run** `supabase/migrations/20261206008100_pet_starter_hearts.sql` (after 080). The last lines say the catch-up is **done**, how many people have a hearts wallet, and how many have had their 3 starter hearts (no names or amounts).
2. **Publish** the app (Q51).

- **Starter hearts:** everyone gets 3 hearts once, the first time they open the pet after this step (new staff too). The pet says "Welcome! Here are 3 hearts to start you off."
- **Catch-up:** kudos posted before the pet started counting now earn hearts too (sender 2, the person it's for 1). This happens once, when the file runs; running it again adds nothing.
- Still only wallet totals are stored, and only you can see your own hearts.

## Step 82 — Team pet: Christmas decorations (added 2026-12-06)

1. **Run** `supabase/migrations/20261206008200_pet_decorations.sql` (after 081). The last lines list 3 decorations, all **taken down**: Christmas in the room, Christmas in the garden, Christmas tree.
2. **Upload the pictures** in the dashboard: Storage → `pet-art` → make a folder `decor` → upload all 12 files from CARE's private folder `Pet art/pet-art upload/decor/` (never the repo: SAFEGUARDS 15): `xmas_tree`, `xmas_present_yellow`, `xmas_present_red`, `xmas_present_green`, `xmas_bows`, `xmas_stocking_red`, `xmas_stocking_gold`, `xmas_stocking_green`, `xmas_wreath`, `xmas_snowman`, `xmas_gtree_1`, `xmas_gtree_2` (all `.png`). They were cut from the licensed Freepik packs in `Pet art/07 Seasonal` (licences in `Pet art/00 Links and licences/Seasonal`).
3. **Publish** the app (Q51).

- **Who sees them:** everyone. **Who controls them:** Admin + Portal manager, in ⚙️ Pet settings → 🎄 Christmas decorations (free, no hearts).
- **Christmas in the room:** twinkle lights on the window and mantel (drawn by the page: they glow softly and shine brightest at night), stockings on the mantel, bows under the shelf.
- **Christmas in the garden:** lights along the house roof, a wreath on the door, a snowman, two little trees.
- **Christmas tree** (big, with presents) stands in the corner by the armchair, the same spot as the "Big leafy plant" gift: Admin picks one. Choosing the tree puts the plant aside (it stays bought).
- **Put all Christmas away** takes everything down in one click (after the holidays).

## Team pet: chimney smoke clouds (Q56, no SQL, added 2026-12-07)

1. **Upload one file** in the dashboard: Storage → `pet-art` → make a folder `effects` → upload `smoke.json` from CARE's private folder `Pet art/pet-art upload/effects/` (never the repo: SAFEGUARDS 15). It holds 4 little cartoon clouds taken from the Freepik "Cartoon smoke set" in `Pet art/Effect` (keep its licence in `Pet art/00 Links and licences`).
2. **Publish** the app (Q56).

- From the afternoon the fireplace is lit, and little clouds puff out of the garden chimney (afternoon, evening, night). Before the file is uploaded, a soft wavy smoke shows instead, so nothing breaks.

## Step 83 — Office team yearly evaluation (added 2026-12-10)

1. **Run** `supabase/migrations/20261210008300_office_evaluation.sql`. The last lines list 3 checklists with 12 items each: Admin Assistant, Scheduling Administrator, Housekeeper (แม่บ้าน). Safe to run again (it never overwrites checklists the GM has edited).
2. **Check the GM has the Portal manager role** (⚙️ People). Only that exact role can run office evaluations; the Admin role alone can't (office staff are admins themselves).
3. **Publish** the app (Q60).

- **Where:** Supervision → Team → Office evaluations (GM). Staff see theirs in Supervision → My supervision.
- **Who scores:** the GM only, once a year, 0–3 per item (0 Not meet · 1 Some meet · 2 Meet 80% · 3 Exceeded 100%). Every 0 or 1 needs a comment with evidence before it can be marked finished.
- **Who sees it:** the GM always. The person, after the GM shares it (then they sign). Extra people the GM picks, once it's finished.
- **No Portal login (e.g. housekeeper):** the GM types a short name, scores, and prints it to go through on paper. It can't be shared or signed in the Portal.
- **Checklists:** the GM can edit them or add a new one (Team → Checklists → Office evaluations → Edit). Each evaluation keeps the checklist it was scored with.

## Step 84 — ABAT exam lock: Admin opens the exam (added 2026-12-10)

1. **Run** `supabase/migrations/20261210008400_abat_exam_lock.sql` (after 083). The last lines list each exam: ABAT says **true** under `admin_opens_exam`; other exams are empty (unchanged). Safe to run again.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q64).

- **Why:** Admin proctors the ABAT exam on a video call (full-screen share), so the exam no longer opens by itself when the lessons are done.
- **Who opens it:** Admin (and the Portal manager) only, in Training → My trainees → ABAT → the learner → **Open exam**. Supervisors see whether it is open but can't open it.
- **How long:** no clock. One opening = one start. Once started, the exam runs until it is handed in or its time limit ends (reloading carries on). If the call ends before they start, click **Close exam**.
- **Re-sit:** Admin opens it again (the 7-day wait and attempt limit still apply).
- **The lock is in the database** (inside `exam_start()`), not just a hidden button. Every opening is kept (who, when).
- **Switch it off or on:** ⚙️ Admin → Training content → ABAT exam → "Admin opens the exam for each person".

## Step 85 — Festival theme (added 2026-12-10)

1. **Run** `supabase/migrations/20261210008500_festival_theme.sql` (after 084). The last line shows one row, `mode` = **off**. Safe to run again (it keeps what Admin has set).
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Upload the tree picture** (once): Storage → `pet-art` → folder `decor` → upload `xmas_web_tree_clean.png` from CARE's private folder `Portal stickers/Web decoration/`, then **rename it to `xmas_web_tree.png`** (never the repo: SAFEGUARDS 15). Without it the festival still works, just without the tree.
4. **Publish** the app (Q65; Q66 puts the lights under the top bar on computers and spreads the Festival page across the width).

- **Who controls it:** Admin and the Portal manager, in ⚙️ Admin → **Festival**. Everyone signed in sees the same thing.
- **Switch:** *By dates* (first and last day both included, Thailand days), *On now*, or *Off*. It starts **off**.
- **What it does:** soft festival colours (light and dark mode), twinkle lights under the tab bar, gentle snow, a faint tree behind the cards, and a greeting card on Home (Admin edits the words).
- **Battery / motion:** each person has a small **Festival** button at the top (this device only): **Full** (snow and blinking lights), **Calm** (colours, tree and still lights; no snow, blinking or blur: saves battery) or **Off** (the normal look). Devices that ask for less motion start on Calm. Phones get a smaller tree and no blur.
- **Sign-in page:** shows the colours, lights and snow from the person's last visit on that device (the database can't be read before sign-in). The tree only shows after sign-in.
- **Next festivals** (Valentine…): add the colours in `app.css` and one line in `festival.js`, then pick it in the Festival page. No new SQL needed.

## Step 86 — Certifications: BCBA badge + one-time leaves (added 2026-12-10)

1. **Run** `supabase/migrations/20261210008600_certifications.sql` (after 085). The last lines list two certifications: **BCBA** (100 leaves, active **true**, announce **false**) and **ABAT certificate** (50 leaves, active **false** for now, announce **true**). Safe to run again (it keeps amounts if you changed them). **If you already ran an earlier copy of 086, run this one again** (it adds the "no board news" part).
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q68).

- **Who gives it:** Admin and the Portal manager only, in ⚙️ Admin → People → **Edit** a person → **Certifications** (tick-box). Nobody can change their own: another Admin or the Portal manager ticks it. The database checks all of this.
- **What a tick does:** gives the **BCBA badge** (all CARE staff see it, like the other badges; the person can choose it for their team card) and **100 Learning Hub leaves** (10 skill points), **once**. A person can hold each certification once. The leaves show in their Learning Hub as "BCBA certification" and are private as before.
- **Board:** it is a setting per certification (`announce`). **BCBA is not announced** on the CARE board (held since long ago, so no news and no reactions); **ABAT stays on the board** as today. The badge still shows on the person's card and collection. To change one: `update public.certifications set announce = true where key = 'bcba';`; it applies to badges given after that.
- **Mistake?** Untick it. The badge and its leaves are taken back, **but only while the leaves are not spent** on skill points (otherwise the box says so). The award is kept as "removed" (nothing is erased) and can be ticked again.
- **Change an amount:** in the SQL Editor, `update public.certifications set leaves = 120 where key = 'bcba';` (affects only future awards).
- **ABAT later:** to add ABAT to the box, switch it on (`update public.certifications set active = true where key = 'abat';`) in the same step that connects ABAT passes and a catch-up for people who already passed. Not done yet.
- **Badge art (licensed, private):** the BCBA badge is a deep metallic blue round medallion with "BCBA" inside a laurel wreath (soft shadows and a domed look for depth), made from a Magnific pack (licence: no sharing, so **never in the repo**, SAFEGUARDS 15). Upload it once: Storage → `pet-art` → make a folder `badges` → upload `bcba.svg` from CARE's private folder `Portal stickers/BCBA badge/` (exact name `bcba.svg`). Until then (or if the link fails) the Portal shows a plain drawn version of the same medallion and wreath that is in the repo. The BACB logo is a registered mark and is not used.

## Step 87 — ABAT reading list inside each module (added 2026-12-11)

1. **Run** `supabase/migrations/20261211008700_abat_readings.sql` (after 086). At the end it shows two small checks: readings per module (a first run gives 3, 2, 4, 3, 2, 2, 2, 4, 2 for Modules 1–9) and the list of columns the browser can read (**`url` must not be in it**). Safe to run again (it only loads the list when the table is empty).
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q70). The Training tab keeps working even before step 1; the readings just appear after it.

- **What learners see:** under each ABAT module, a fold-out **Readings** with Required, Course text and Recommended items. A reading that belongs to two modules shows in both; the second one says "Also in Module N. Skip it if you've already read it there."
- **Links:** each reading has an optional **Open** link. Until Admin adds one it shows "Link soon". Links follow the same rule as the ABAT lesson links: only Admin / Portal manager, supervisors and running ABAT learners get them; others see "Assigned learners only".
- **Who changes it:** Admin and the Portal manager only (checked in the database): ⚙️ Admin → Training content → ABAT → Course modules → under a module, **Readings** → **+ Add reading**, **Edit**, **Remove**.
- **The PDFs are not stored in the Portal or on GitHub** (journal copyright). Upload each to CARE's Google Drive, set "anyone with the link can view", and paste the share link into the reading.
- **The old single "Required & Recommended Readings" document** is removed by this migration (its text stays in the private ABAT course setup file) because the same list now sits under each module.

## Step 88 — QCD scores: "Accept" + red dot on Supervision (added 2026-12-14)

1. **Run** `supabase/migrations/20261214008800_qcd_accept.sql` (after 087). The last line shows one row: on a first run **`before_accept_existed`** = all your old QCD sessions, **`waiting_now`** = 0. Safe to run again (the old sessions are marked only the first time).
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q73). Before step 1 the app keeps working; there is just no dot and no Accept button.

- **Who gets it:** everyone who is given QCD sessions (Junior, Senior, QCD). A **red dot** shows on their Supervision tab until they open each new session and press **Accept**. Opening the tab does **not** clear it. If a session is from an earlier year, it is listed at the top of My supervision under "Waiting for you to accept".
- **Who sees the status:** QCD, supervisors and Admin (the people who already see the sessions): "Waiting to accept" on the session, "Accepted by [name] on [date]" inside it, and "N to accept" next to the person in the team list.
- **Old scores:** everything recorded before this step is marked "Recorded before the Accept step existed" and needs nothing from anyone.
- **If a score is edited later,** the acceptance is cleared and the person accepts the changed score again.
- **Only the scored person** can accept their own session (checked in the database).

## Step 89 — Team pet: more ways to earn hearts (added 2026-12-15)

1. **Run** `supabase/migrations/20261215008900_pet_hearts_more.sql` (after 088). The last two lines show **hearts counted until** (a Monday, Thailand time) and **catch-up 089: done**. Safe to run again (the catch-up runs only once).
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q74: new wording on the pet page).

- **Thank-yous to a person** earn hearts **posted or private**: the person it's for gets **1**, the sender gets **2**. A kudos request waits until Admin posts or declines it. Nobody earns from a thank-you to themselves. Posted thank-yous to a team still earn the sender 2.
- **Ideas and concerns:** the sender gets **3 hearts** once the team has **replied** (not an internal note). At most **3 per person per week** (Monday to Sunday, Thailand time); extra messages still arrive but earn nothing that week. Problems and questions earn nothing.
- **When:** in the Monday batch, as before.
- **Catch-up (once, "from the start"):** this step also gives hearts for everything **before** the "hearts counted until" time under the new rules: private or declined thank-yous to a person and ideas / concerns the team replied to, from the very first message. Thank-yous already posted on the board are not counted twice. It runs once (the last line says **catch-up 089: done**); running the file again adds nothing. Those hearts show on the pet page straight away (the catch-up is not a Monday batch); everything after that time comes in the Monday batch.
- **Privacy:** anonymous senders earn through the same locked link; only wallet totals are stored and only you see your own (SAFEGUARDS 12 updated).

## Step 90 — Team pet: treats are free (added 2026-12-15)

1. **Run** `supabase/migrations/20261215009000_pet_free_treats.sql` (after 089). The last line must say **false** (the treat no longer spends hearts). Safe to run again.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q75: the button says "Treat · free").

- **What changed:** a treat costs **no hearts**. Anyone can give one. The limit stays: **2 treats a day for the whole team** (Thailand days), no name shown. Room gifts and tricks still cost hearts.

## Step 91 — Team pet: hearts for Admin / HR who mark an idea or concern Resolved (added 2026-12-15)

1. **Run** `supabase/migrations/20261215009100_pet_hearts_solved.sql` (after 090). The last two lines must say **false** (the app can't read the "paid" mark) and **true** (Resolved pays hearts). Safe to run again.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q76: a short note and a thank-you line in the CARE Connect reply window).

- **Who earns:** **Admin and HR** (the people who answer the Admin inbox). The Portal manager, supervisors, QCD and seniors do not earn this.
- **What earns:** an **idea** or **concern** set to **Resolved** after the team has **replied** (a reply the sender can see, not an internal note). Problems, questions and thank-yous earn nothing this way.
- **How much:** **3 hearts, straight away** (not the Monday batch). No weekly limit.
- **Once only:** each message pays one time. Re-opening it and marking it Resolved again earns nothing more. Messages that were already Resolved before this step earn nothing (nobody recorded who resolved them).
- **Not your own:** if you sent the message yourself, marking it Resolved earns nothing.
- **Privacy:** the hearts go to the person who clicked Resolved, never the sender. Only a yes/no mark and wallet totals are stored; you see only your own hearts (SAFEGUARDS 12 updated).

## Step 92 — Hours dashboard (added 2026-12-15)

1. **Run** `supabase/migrations/20261215009200_hours_dashboard.sql` (after 091). The last result must show **hours_dashboard** with **anon can run it = false**. Safe to run again. It adds one function and no table.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows (nothing new to check, but it is the usual last step).
3. **Publish** the app (Q77: Hours → **Dashboard** tab).

- **Who sees it:** **Admin and the Portal manager** only (checked in the database; a supervisor, QCD, therapist or HR who calls it gets "Only Admin and the Portal manager can open the hours dashboard"). The Dashboard tab only shows for them. It is always on, with no switch.
- **What it shows:** company totals only, no names and no one's own hours. A headline total of **all billable hours** (direct + supervision, added on top of each other; QCD is free to families and not counted) (with "years non-stop", people ever and now, this year vs the same months last year), hours per year (2017 onward, with an "Each year / Adding up" switch), therapists per year (still at CARE vs have since left), a ring for who gives the hours, a ring for Therapy / Shadow / Clinic, month by month for 2025 onward, a month heat-map, busiest / quietest month and average hours per person. Every chart has a "Show as a table".
- **Where the numbers come from:** years before the monthly uploads = the one-total-per-person-per-year summaries (school shadow counted with therapy, no split by type); 2025 onward = Admin's monthly uploads. A year with both adds them, like By year does. "This year so far" is dashed and compared with the same months of last year.
- **Who counts as "have since left":** anyone with hours in an earlier year but **none in the latest year** (or marked exited in the Portal). Nobody has to be marked as left by hand. (If you run 092 again after the first run, this rule replaces the earlier "exited only" one; it is safe.)
- **Not in it:** number of sessions or clients. The Portal does not store them (children's data stays out). That would need a separate counts-only import.

## Step 93 — Hours dashboard: people with no Portal record (added 2026-12-15)

Why: the old-year imports only saved people who have a record in the Portal, so former therapists (and part-timers) with no record were missing from the dashboard's people and hours. This adds them as anonymous totals.

1. **Run** `supabase/migrations/20261215009300_hours_dashboard_others.sql` (after 092). The last result must show `hours_year_others`, **RLS on = true**, rows = 0, **anon can run it = false**. Safe to run again. Do **not** run 092 again after this (093 replaces its functions).
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Run the two private import files again** (they are in `Portal people/Import 2025/`, not in GitHub), one at a time, in this order: **`2024/2017-2024 hours import.sql`**, then **`2025 hours import.sql`**. They now also save the people with no Portal record. Everyone who matched a Portal record gets exactly the same numbers as before (they replace the same rows). Read the check table at the end of each.
4. **Publish** the app (Q78).

- **What is stored for those people:** a short one-way code (not the name, not reversible by the app), the year, and direct / supervision / QCD hours. No names. Only Admin and the Portal manager can read the table, and only the dashboard function uses it.
- **How they count:** like everyone else: "have since left" = hours in an earlier year but none in the latest year. They add to people per year, people ever, and the yearly hours. The **month charts and the Team list still show Portal people only** (their months were never saved).
- **Same person under two spellings** in different years would count twice; the import already merges the known nicknames.
- Also in Q78: **Clinic and supervision are one slice** in the "What the hours are" ring and the month chart.

## Step 94 — Hours: one "Part-time team" slot for people with no Portal record (added 2026-12-16)

Why: when Admin uploads a month, a name with no Portal record (a part-timer) used to be skipped, so their hours were lost from the totals. Now the upload puts all such names into ONE shared slot for that month. Nobody needs a Portal record or a login for it. Use it from the next monthly upload on; past months stay as they are.

1. **Run** `supabase/migrations/20261216009400_hours_parttime_team.sql` (after 093). The last result must show `hours_months_parttime`, **RLS on = true**, rows = 0, **anon can save = false**, **anon can read = false**. Safe to run again. Do **not** run 092 or 093 again after this (094 replaces the dashboard function).
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q85).
4. Next monthly upload: Admin → Hours → add the sheet as usual. Names with no match now show **Part-time team** in the list and are added together; the line under the table says how many names and how many hours. If one of them is really a Portal person, pick that person in the dropdown instead. Saving a month again replaces the slot too; **Remove month** removes it with the month.

- **What is stored:** one row per month: Therapy, Shadow, Clinic, Supervision hours added together, and **how many names** were merged (a number). No names, no codes.
- **Who sees it:** the same people who can open Hours → Team (Admin, Portal manager, supervisors) see one extra line, **Part-time team**, under the table. Admin and the Portal manager also get the hours inside the Dashboard totals.
- **How it counts:** the hours add to the company totals and the month charts. The slot is **not a person**: it is never counted in people or headcount, has no badges, and its hours stay out of the "hours per person" average.
- **Rules:** only Admin can save (checked in the database). A name that matches two Portal people (**Pick one**) still has to be picked by hand, so it is never put in the slot by accident.


## Step 95 — Incident reports: body marks on arms, hands, legs and feet were not saved (added 2026-12-16)

Why: the body picture on an incident report lets the writer tap body parts. When the report was saved, the database dropped every mark on an arm, hand, thigh, knee, lower leg or foot (their names have a capital R_ / L_). Head, neck, chest, belly and face marks were kept. The writer still saw their marks while editing, but a supervisor or Admin/HR opening the saved report saw an empty picture.

1. **Run** `supabase/migrations/20261216009500_incident_body_marks.sql` (after 094). The last result must show `fixed = true`. Safe to run again. Nothing is deleted.
2. **Publish** the app (Q87). No app change is needed for the fix itself; Q87 only changes the version number.
3. **Reports already saved:** the lost marks were never stored, so they cannot come back. A report that was Draft or Waiting for supervisor can be opened by its writer and the marks tapped again (then Sign and send again). A report the supervisor has already signed cannot be edited: ask the writer to add the body area in the description, or ask Admin if the report must be corrected. The text part of every report (what it was, what happened) is unaffected.
4. To see which reports may be affected (case code and date only, no names): in the SQL Editor run `select id, case_code, occurred_on, status, symptoms from public.incident_reports where cardinality(body_areas) = 0 and cardinality(symptoms) > 0 order by occurred_on;` — reports with an injury type but no body area, most likely lost marks.

## Step 96 — ABAT roadmap, 15 h fieldwork log, ABAT certification badge (added 2026-12-16)

Why: Songg's "Task Analysis to become ABAT" plan. Everyone on the ABAT course or ABAT track gets a step-by-step roadmap in Supervision → My supervision: the steps before the QABA exam (40 h course, 15 h supervised fieldwork, Competency Assessment, Fieldwork Verification, Agreement, eligibility check), then the steps that keep the certification going (monthly log, group agenda, 12 CEUs, renewal every 2 years). The person ticks each step; steps that need a supervisor go to their contracted ABAT supervisor to confirm. The person types their own QABA certification date; the renewal date shows, with a reminder 2 months before. Admin, the Portal manager and supervisors edit the steps and paste the QABA form links. ABAT certification is switched on in the Certifications box (badge + 50 Learning Hub leaves).

1. **Run** `supabase/migrations/20261216009600_abat_roadmap.sql` (after 095). The last result must show `roadmap_steps = 11` and `BCBA 100 leaves, ABAT (QABA certified) 50 leaves`. Safe to run again. Nothing is deleted.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q88).
4. **Form links:** Supervision → Team → ABAT hours → ABAT roadmap → **Edit steps**. Edit each step and paste its QABA form as a Google Drive link ("anyone with the link can view"). Links are never put in the code.
5. **Catch-up for people already certified:** ⚙️ Admin → People → Edit person → Certifications → tick **ABAT (QABA certified)**. This gives the badge and the 50 leaves once (another Admin or the Portal manager ticks your own). They can type their certification date on their roadmap.
6. **15 h fieldwork and supervisor confirms** need the person on the ABAT track with a contracted supervisor (⚙️ Admin → Hours → ABAT track), the same as the monthly ABAT hours.

## Step 97 — Red dots for things waiting for you (added 2026-12-17)

Why: people miss forms they need to finish. A red dot now stays on the **Supervision** tab (and on **My supervision** inside it) until the person has: accepted every QCD score, signed their yearly review once it is shown, signed a shared supervisor evaluation (supervisors) or office evaluation (office staff), and, **in December only**, submitted this year's year-end reflection. A "Waiting for you" box at the top of My supervision lists them and jumps to each one. Supervisors also get a red dot on **Reports & Forms** while an incident report sent to them is waiting for their review; it goes when they sign it as reviewed. The check only counts the person's own items: no names, no scores.

1. **Run** `supabase/migrations/20261217009700_todo_dots.sql` (after 096). The last result must show `Portal 097 ready: red dots`. Safe to run again. Changes no data.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows (no new table).
3. **Publish** the app (Q90). Before the SQL is run, the app still shows the old QCD-only dot.

## Step 98 — Hours dashboard: who has really left (added 2026-12-22)

Why: the dashboard counted anyone with no hours in the latest year as "left", so people who still work here were counted by mistake. Now someone with a Portal record has left only when **Admin → People → Edit person** says **Left CARE**. People with no Portal record count as left unless their one-way code is on a small locked list. New on the dashboard: **People who left, each year** (number and %), each person counted once in the last year they have hours. Still totals only, Admin and Portal manager only.

1. **Run** `supabase/migrations/20261222009800_dashboard_who_left.sql` (after 097). The first line of the result must say `Portal 098 ready`. Any other lines are people with no hours in the latest year who are not marked Left CARE (names show only in the SQL Editor): if one of them has left, mark them in Edit person. Don't run 092, 093 or 094 again afterwards. Changes no hours; safe to run again.
2. **People with no Portal record who still work here:** open the private file `Portal people/Who still works here (no Portal record).sql`, change `left` to `here` for them, and run it. Never commit that file.
3. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
4. **Publish** the app (Q91).

## Step 99 — CARE Binder self-study in the Learning tab (added 2026-12-23)

Why: new staff can read how the CARE Binder works, then practise in a safe copy. A **CARE Binder** card in the Learning tab has the lessons for the person's level (therapist, supervisor or admin), an **Open practice binder** button and a short checklist they tick themselves. Supervisors, QCD, Admin and the Portal manager see who has finished in Learning → Team. Applicants, and HR with no other role, don't see the card. The practice binder has invented children and staff only; it is kept in a private store and runs in a locked box that can't reach the Portal or Binder logins (SAFEGUARDS 17).

1. **Run** `supabase/migrations/20261223009900_binder_self_study.sql` (after 098). The last result must show `Portal 099 ready` and `private`. Safe to run again. Changes no existing data.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q92). Before the SQL is run, the card simply doesn't show.
4. **Upload the practice binder:** Learning → **Manage topics** → bottom of the page → **Practice binder file** → choose the `CARE-binder-practice-….html` file. Admin and Portal manager only.
5. **After each Binder update:** upload the new practice copy in the same place. It replaces the old one; everyone's practice starts fresh, and their ticks stay.
6. **Test once** on a real iPhone and iPad: open it, tap a role, press Start over, and print a report.

## Step 100 — QCD goals list + Recommendations (added 2026-12-23)

Why: therapists asked for it. Goals are now a list: at each QCD session the scorer ticks every previous goal **Achieved** or **Continue** (continued goals come back next time) and can add new ones. The person sees the goals they are working on and the ones achieved. Each session also has a **Recommendations** box: the person sees it in their QCD results, but it is not in the yearly review or the year report. Same people as before: the person (their own), QCD, supervisors and Admin see them; QCD and supervisors write them.

**Do this before closing 2026** (Supervision → Close the year): closing deletes the year's QCD sessions, and the goals written in them must be copied to the new list first. Goals in the new list are kept when a year is closed.

1. **Run** `supabase/migrations/20261223010000_qcd_goals.sql` (after 099). The result must say `Portal 100 ready: QCD goals`, with the number of goals and people. The first run copies the "New goals" text of each person's latest session as their first open goal; running it again doesn't copy twice. Don't run 045, 048, 071 or 088 again afterwards.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q93) straight away.
4. **Check** one person in Supervision → Team: their goal shows under **Goals → Working on now**. Then 2026 can be closed when you are ready.

## Step 101 — Red dots for ABAT items waiting for the supervisor (added 2026-12-23)

Why: ABAT supervision hours, 15 h fieldwork lines and roadmap steps wait for the contracted supervisor to confirm, but nothing told the supervisor. Now they get the red dot on the Supervision tab and a line in **Waiting for you** (My supervision). It goes away when everything is confirmed or sent back. Only the contracted supervisor sees it.

1. **Run** `supabase/migrations/20261223010100_abat_todo_dots.sql` (after 100). The result must say `Portal 101 ready: ABAT red dots`. Safe to run again. Changes no data. Don't run 097 again afterwards.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q94).

## Step 102 — Pet rain choice (added 2026-12-23)

Why: Admin and the Portal manager can now choose rain or no rain for the team pet (CARE Connect → Pet settings). Everyone sees the same sky; the choice lasts for today, then it follows the season again. The new shower comes with the same app version and needs no SQL.

1. **Run** `supabase/migrations/20261223010200_pet_sky.sql` (after 101). The result must say `Portal 102 ready: pet rain choice`. Safe to run again. Changes no existing data. Don't run 080, 081 or 082 again afterwards.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q97). Before the SQL is run, the shower works and the rain buttons show an error.

## Step 103 — Pet snow choice (added 2026-12-23)

Why: the choices in Pet settings are now **Follow the season** (only the background changes, nothing falls), **Rain** and **Snow**. Rain or snow lasts for today.

1. **Run** `supabase/migrations/20261223010300_pet_snow.sql` (after 102). The result must say `Portal 103 ready: pet snow choice`. Safe to run again. Don't run 102 again afterwards.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q98). Before the SQL is run, the Snow button shows an error.

## Step 104 — CARE Binder lessons and checklist update (added 2026-12-26)

Why: the CARE Binder changed (v2026-12-25-FS). The lessons for all three levels are new, and the practice checklist has 3 more therapist items and 4 more supervisor items. Old ticks stay; anyone who had finished shows as not finished until they tick the new items.

1. **Run** `supabase/migrations/20261226010400_binder_checklist_items.sql` (after 103), **before** publishing. The result must say `Portal 104 ready: CARE Binder checklist` with 9, 8 and 3 items. Safe to run again. Changes no saved data. Don't run 099 again afterwards.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Publish** the app (Q99). If it is published before the SQL, ticking a new item shows an error.
4. **Upload the new practice file:** Learning → **Manage topics** → **Practice binder file** → `CARE-binder-practice-v2026-12-25-FS.html`. Then open it: Practice Child A, Behavior tab, must show three plans.

## Step 105 — New badges (added 2026-12-27)

Why: five new hand-given badges (Growth seeker, Shining ray, Helping hand, AAC experience, BIP Master), given by Supervisors and Admin / Portal manager. **Binder training complete** comes by itself when someone has ticked their whole CARE Binder practice checklist. Passed probation has a new shiny picture (no SQL needed for that).

1. **Run** `supabase/migrations/20261227010500_new_badges.sql` (after 104), **before** publishing. The result must say `Portal 105 ready: new badges`. Safe to run again. Changes no saved data. Don't run 055, 079, 086, 096 or 099 again afterwards.
2. **Run** `supabase/checks/rls_check.sql`: it must return no rows.
3. **Upload the art** (licensed, so never in GitHub): Storage → `pet-art` → `badges` → upload the 6 files from `Portal stickers/New badges – drop art here/out-round5/upload to pet-art badges/`. Keep the names. Until then the Portal shows plain versions.
4. **Publish** the app (Q100). If it is published before the SQL, giving AAC experience shows an error and the Binder badge doesn't appear.
