// CARE Binder self-study: the lessons (Songg's text, word for word) and the practice checklists.
// To change a lesson, edit the lines here. Checklist keys must match private.binder_items (Portal 099).
export const TRACKS = {
  therapist: { label: 'Therapists', title: 'Therapists (junior, senior, QCD)', role: 'Junior therapist or Senior therapist' },
  supervisor: { label: 'Supervisors', title: 'Supervisors and directors', role: 'Supervisor' },
  admin: { label: 'Admin', title: 'Admin', role: 'Admin' },
};

export const ITEMS = {
  therapist: [
    ['session', 'Start a 1:1 session with hours, then End & Save'],
    ['data_ways', 'Record one target in each way of taking data', 'Practice Child A, lessons 1 to 9'],
    ['shadow', 'Do a School Shadow session'],
    ['bip', 'Log a behaviour (BIP)'],
    ['toilet', 'Add a toilet trip'],
    ['comm_board', 'Write on the Communication board'],
  ],
  supervisor: [
    ['visit', 'Start a supervision visit, then Finish & Preview'],
    ['edit_target', 'Edit a target', 'Inside a supervision visit'],
    ['toilet_on', 'Switch on toilet training', 'Practice Child B, Program Edit'],
    ['day_report', 'Open a Day report and print it', 'Report tab; Practice Child D has past sessions'],
  ],
  admin: [
    ['staff_access', 'Change someone’s access', 'Admin page, Staff & Access'],
    ['cover', 'Give cover days', 'Admin page, Cover'],
    ['full_export', 'Do a Full Export', 'Admin page, Data & Storage'],
  ],
};

export const LESSONS = {
  "therapist": [
    {
      "title": "EVERYONE, BEFORE YOU START",
      "numbered": false,
      "lines": [
        "Close the app completely and open it again. The version number (top of the screen / login page) must be the newest.",
        "You see only the children you work with. The admin, and anyone not on a child's case, can only read.",
        "Log out on a shared device. The binder also signs you out once a day by itself (never during a session or while you type).",
        "Yellow \"Update ready\" button: finish what you are typing, then press it. The binder never reloads by itself.",
        "Red \"Save failed\" = NOT saved. Check the connection and press Save / End & Save again. The red message fades after 20 seconds; nothing on the screen is lost.",
        "Dates are written day.month.year (04.01.27)."
      ]
    },
    {
      "title": "START AND END A SESSION",
      "numbered": false,
      "lines": [
        "Type the Hours first. You cannot Start, or End & Save, without them. You can fix the hours while the session runs.",
        "Pick 1:1 or Shadow before Start. 1:1 opens the Session tab. Shadow opens the School Shadow tab (the strip turns clay colour).",
        "One child at a time: End & Save (or Discard) before you open another child.",
        "End & Save tells you how many targets have no data. You can still save; empty targets stay blank.",
        "If the iPad reloads in a session, your taps come back on the Session tab. Do not start again: open the child and carry on."
      ]
    },
    {
      "title": "RECORDING (1:1)",
      "numbered": false,
      "lines": [
        "Each trial / step has two boxes. Use NR and the prompt codes where they apply.",
        "\"Last trial\" and \"Mark every empty step\" help you finish a target. The cheat-sheet explains the codes.",
        "Blue banner = a step has met its criteria. Yellow banner = ready to master (a supervisor decides).",
        "SENIORS: \"Meet criteria\" in the blue banner moves the target to the next step (a session must be running). The last step does not move: it becomes Ready to master.",
        "JUNIORS: you have no button. Tell your supervisor.",
        "Bell banner \"Supervisor updated this client\": read the changes, then Dismiss."
      ]
    },
    {
      "title": "SCHOOL SHADOW",
      "numbered": false,
      "lines": [
        "Tap a box, choose C / I / NR / N/A and a prompt code if you used one. Clear empties the box.",
        "Write your School Shadow session note on the School Shadow tab (not in Team Notes).",
        "Two therapists on one day: the 2nd therapist presses \"Reload now\" BEFORE starting.",
        "For NET, the 2nd therapist adds their trials onto the numbers already shown (one combined point for the day)."
      ]
    },
    {
      "title": "BEHAVIOUR (BIP) AND ABC",
      "numbered": false,
      "lines": [
        "BIP Log: one row per function. Type a Count for every function you watched (0 if it did not happen), then tap Log ONCE. A blank box is not logged.",
        "Rate plans need the session hours.",
        "Grey BASELINE tag: log as usual. The supervisor starts the plan later.",
        "The ABC log is grouped by month."
      ]
    },
    {
      "title": "NOTES",
      "numbered": false,
      "lines": [
        "Team Notes tab, \"Communication board\": junior, senior and QCD therapists write here. Supervisors read it.",
        "Sup Notes come from your supervisor. Read them by day (newest open). Green = General, purple = Parent."
      ]
    },
    {
      "title": "TOILET TAB (only shows if a supervisor switched it on for the child)",
      "numbered": false,
      "lines": [
        "In a running 1:1 session: \"New trip\" or \"Accident\". From your sheet afterwards: \"Add after session\" (today and up to 2 days back).",
        "A trip has: planned time, actual time, result S (success) / P (success with prompt) / Non (not successful), and a remark. If there is a check-in, type the time and tap Dry or Wet.",
        "Wet at check-in adds an accident entry: check its time and remark.",
        "An accident is its own entry. It never replaces a planned trip. Write what happened just before it.",
        "Planned time is filled by the app. If the first one of the day is empty, type it from your sheet. After Save only a supervisor can change it.",
        "Press Save on EVERY trip card. \"Not saved\" means it is not in the database yet.",
        "You can change your own trips. For a colleague's trip, ask a supervisor.",
        "Everyone working with the child that day adds to the same list.",
        "Read the Program notes before you start."
      ]
    },
    {
      "title": "SAY IT OUT LOUD",
      "numbered": true,
      "lines": [
        "Hours first, then Start.",
        "One child at a time.",
        "Red \"Save failed\" = press Save again.",
        "Blue banner: read it. Seniors move the step; supervisors master.",
        "Log every behaviour function in one go.",
        "Every toilet trip gets its own Save."
      ]
    }
  ],
  "supervisor": [
    {
      "title": "EVERYONE, BEFORE YOU START",
      "numbered": false,
      "lines": [
        "Close the app completely and open it again. The version number (top of the screen / login page) must be the newest.",
        "You see only the children you work with. The admin, and anyone not on a child's case, can only read.",
        "Log out on a shared device. The binder also signs you out once a day by itself (never during a session or while you type).",
        "Yellow \"Update ready\" button: finish what you are typing, then press it. The binder never reloads by itself.",
        "Red \"Save failed\" = NOT saved. Check the connection and press Save / End & Save again. The red message fades after 20 seconds; nothing on the screen is lost.",
        "Dates are written day.month.year (04.01.27)."
      ]
    },
    {
      "title": "SUPERVISION VISIT",
      "numbered": false,
      "lines": [
        "Pick the Type (1:1 Overlap / Clinic / School Observation) and press Start supervision.",
        "Make your changes, then \"Finish & Preview\" (it counts your changes) and Print, or \"Close Without Printing\". Cancel asks first.",
        "Covering as therapist: use the \"Cover as therapist\" panel (it has its own Hours box). On another supervisor's case you can run a session but not change the program."
      ]
    },
    {
      "title": "PROGRAM AND TARGETS",
      "numbered": false,
      "lines": [
        "On each lesson row: tap the status pill to change status, Edit, or the \"...\" menu.",
        "\"Meet criteria\" in the banner can pick any step. To master, use the \"Mastered\" button. Seniors can move steps; only supervisors master.",
        "Tally targets: change the goal (Goal count and Per minutes) in Edit Target."
      ]
    },
    {
      "title": "REPORTS",
      "numbered": false,
      "lines": [
        "Report tab, Day report: by default notes, behaviour and only the lessons you changed that day, with no lesson graphs.",
        "Tick boxes add: Updated / All lessons with graphs, School Shadow, maintenance and stimuli, reinforcer list, toilet training.",
        "The response (R) prints under each SD.",
        "School Observation prints only the School part."
      ]
    },
    {
      "title": "NOTES",
      "numbered": false,
      "lines": [
        "Sup Notes: pick General or Parent before Add. Edit can move a note between them.",
        "Style buttons (bold, underline, yellow / green highlight): select words, tap a style. Leave the [b] marks in the box: they keep the style.",
        "You read the Communication board (Team Notes); junior, senior and QCD therapists write it."
      ]
    },
    {
      "title": "BEHAVIOUR PLANS",
      "numbered": false,
      "lines": [
        "Add BIP: choose \"Collect baseline\" (default) or \"Start plan now\".",
        "Later: Graphs, then \"Implement plan\" (date, baseline summary, note). The same button changes the date or goes back to baseline.",
        "Plans made before 17 December: type the Goal value and Deadline again in Edit BIP.",
        "The BIP definition keeps the line breaks you type."
      ]
    },
    {
      "title": "TOILET TRAINING",
      "numbered": false,
      "lines": [
        "Switch it on in Program Edit, \"Toilet training\".",
        "The interval box starts EMPTY: type it (we usually start at 30 minutes). Set the first trip time (optional), check-in only if the program has one, and after an accident: Keep the planned times or Restart from the accident.",
        "Changes to the schedule are kept with their start date. Stop hides the tab and keeps the data. Mastered removes the tab.",
        "You can add or fix trips on any past date, move a planned time (shows \"moved by\"), and delete a trip (it asks first).",
        "Write the Program notes and keep the toilet Reinforcer list.",
        "\"Last 7 days\" and the Remark log count saved trips only."
      ]
    },
    {
      "title": "CASE INFO, COVER, BREAKS",
      "numbered": false,
      "lines": [
        "You can change date of birth and diagnosis (seniors can edit the rest of Case Info, not these two).",
        "Each medicine has a Started date. Reinforcers have a pencil to edit (needs a visit or session on the case).",
        "Cover days: case \"...\" menu, \"Give cover\", pick the person and tap the days. They can read the case 3 days before (you can change that) and record on the cover days.",
        "Breaks: case \"...\" menu, \"Breaks\" (sick / absent / holiday). They show as lines on the graphs."
      ]
    },
    {
      "title": "ARCHIVES (use a computer)",
      "numbered": false,
      "lines": [
        "Two kinds: 1:1 (by months) and School Shadow (by school term). The School Shadow file holds School notes only; 1:1 notes are in the 1:1 file.",
        "Then you can Clean up from the file, and \"Load back\" if ever needed.",
        "Load back also returns the first-trial results that Clean up removed. It never replaces anything already in the binder.",
        "The toilet data is included. Clean up keeps the last 14 days with trips."
      ]
    },
    {
      "title": "SAY IT OUT LOUD",
      "numbered": true,
      "lines": [
        "Finish & Preview to end a visit.",
        "Seniors move steps; supervisors master.",
        "Pick General or Parent before Add.",
        "Toilet interval: type it.",
        "Archive before Clean up."
      ]
    }
  ],
  "admin": [
    {
      "title": "EVERYONE, BEFORE YOU START",
      "numbered": false,
      "lines": [
        "Close the app completely and open it again. The version number (top of the screen / login page) must be the newest.",
        "You see only the children you work with. The admin, and anyone not on a child's case, can only read.",
        "Log out on a shared device. The binder also signs you out once a day by itself (never during a session or while you type).",
        "Yellow \"Update ready\" button: finish what you are typing, then press it. The binder never reloads by itself.",
        "Red \"Save failed\" = NOT saved. Check the connection and press Save / End & Save again. The red message fades after 20 seconds; nothing on the screen is lost.",
        "Dates are written day.month.year (04.01.27)."
      ]
    },
    {
      "title": "ADMIN PAGE",
      "numbered": false,
      "lines": [
        "\"Staff & Access\": role, active, assigned children. A change shows only after the database confirms it.",
        "\"Cover\": give and check cover days.",
        "\"Data & Storage\": Full Export, archives, Clean up, Load back."
      ]
    },
    {
      "title": "WHAT THE ADMIN CAN CHANGE",
      "numbered": false,
      "lines": [
        "On the children's pages you can read everything but not record.",
        "In Case Info you can also change date of birth and diagnosis."
      ]
    },
    {
      "title": "FULL EXPORT",
      "numbered": false,
      "lines": [
        "Downloads everything (including toilet trips) as one file.",
        "If any part fails to read, there is no file: try again."
      ]
    },
    {
      "title": "ARCHIVES AND CLEAN UP (use a computer)",
      "numbered": false,
      "lines": [
        "Two kinds of archive: 1:1 (by months) and School Shadow (by school term). The School Shadow file holds School notes only.",
        "Make and keep the archive file BEFORE Clean up. Clean up works from the file, asks you to type REMOVE, and keeps the newest 2 notes.",
        "Toilet data is included; Clean up keeps the last 14 days with trips.",
        "Load back shows a preview first and never overwrites what is in the binder."
      ]
    },
    {
      "title": "SAY IT OUT LOUD",
      "numbered": true,
      "lines": [
        "Archive first, then Clean up.",
        "Check the export file exists before you rely on it.",
        "Change access, then confirm it shows."
      ]
    }
  ]
};
