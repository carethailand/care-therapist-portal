// CARE Binder self-study: the lessons (Songg's text, word for word) and the practice checklists.
// To change a lesson, edit the lines here. Checklist keys must match private.binder_items (Portal 104).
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
    ['bip', 'Log a behaviour (BIP)', 'Practice Child A, Behavior tab'],
    ['toilet', 'Add a toilet trip'],
    ['comm_board', 'Write on the Communication board'],
    ['graph', 'Read a graph before teaching: up, flat or down?', 'Practice Child A, lessons 1, 5 and 6'],
    ['focus_step', 'Task Analysis: record the focus step, then "Other steps prompted"', 'Practice Child A, lessons 2 and 3'],
    ['net_data', 'Type NET numbers from a raw data sheet (Correct and Total)', 'Practice Child D, Shadow session'],
  ],
  supervisor: [
    ['visit', 'Start a supervision visit, then Finish & Preview'],
    ['edit_target', 'Edit a target', 'Inside a supervision visit'],
    ['toilet_on', 'Switch on toilet training', 'Practice Child B, Program Edit'],
    ['day_report', 'Open a Day report and print it', 'Report tab, then the Day report button; Practice Child D has past sessions'],
    ['focus_choose', 'Choose the focus step', 'Practice Child A, lesson 2, Program Edit'],
    ['phase_line', 'Edit an SD and draw a phase line, then look at "Changes"', 'Inside a supervision visit'],
    ['progress_report', 'Open the Progress Report', 'Report tab, Practice Child D'],
    ['implement', 'Implement a behaviour plan', 'Practice Child A, "Cries when the tablet is taken away", Graphs'],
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
        "Close the app completely and open it again. The version number must be v2026-12-25-FS or newer (login page). An older version still uses the old rules.",
        "Junior and senior therapists see only their own children and the ones they cover. QCD can open every child, but records only on their own.",
        "Log out on a shared device. The binder also signs you out once a day by itself (never during a session or while you type).",
        "Yellow \"Update ready\" button: finish what you are typing, then press it. The binder never reloads by itself.",
        "Red \"Save failed\" = NOT saved. Check the connection and press Save / End & Save again. The red message fades after 20 seconds; nothing on the screen is lost.",
        "Yellow bar \"This case was updated elsewhere\": press Reload now. Your taps in a running 1:1 session stay. If a supervisor changed a lesson while you were recording, both changes are kept.",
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
        "% correct: type Correct and Total, then the first and last trial. A first or last trial alone is saved too. \"Same as first\" copies the first trial into the last.",
        "Rating: tap the number. The words under it tell you what it means.",
        "The cheat-sheet explains the prompt codes.",
        "Purple line on a graph = the supervisor changed the plan there. The date and a short reason are under the graph."
      ]
    },
    {
      "title": "TASK ANALYSIS (1:1)",
      "numbered": false,
      "lines": [
        "Look for FOCUS: that is the step you teach now. It can be one step, more than one, or all steps.",
        "The supervisor chooses the focus step. The binder never moves it. \"Forward\", \"Backward\" and \"Total task\" are only labels.",
        "Focus step and steps marked \"met\": let the child try without help, and record what happened (C, I, NR or the prompt you had to use).",
        "All the other steps: prompt them. Tap \"Other steps prompted\" and pick the code. It fills only the empty steps that are not in focus and not met.",
        "If all steps are in focus, record every step. \"All C / I\" fills the empty ones in one tap; then change the ones that were different.",
        "\"2 of 3 in a row\" under the focus step shows how close it is. The numbers come from the lesson."
      ]
    },
    {
      "title": "BANNERS",
      "numbered": false,
      "lines": [
        "Blue \"criteria met\" = a step is ready to move on. Read what comes next.",
        "SENIORS: press \"Move focus\" (Task Analysis) or \"Meet criteria\" (First trial), then Confirm. It goes to the next step only, and your session must be running.",
        "JUNIORS AND QCD: you have no button. Tell a senior or the supervisor.",
        "Blue \"All steps met\" = now the whole task: every step correct in the same session, a few sessions in a row.",
        "Yellow \"may be lost\" = a met step was not correct in 3 sessions in a row. Keep letting the child try it. A supervisor decides.",
        "Yellow \"Ready to master\" = wait for a supervisor. Only supervisors press Mastered.",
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
        "For NET, type only your OWN Correct and Total. Each session is its own point on the graph. Earlier sessions show under \"Earlier today\": do not add them to yours."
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
      "title": "NOTES AND BREAKS",
      "numbered": false,
      "lines": [
        "Team Notes tab, \"Communication board\": junior, senior and QCD therapists write here. Supervisors read it.",
        "Sup Notes come from your supervisor. Read them by day (newest open). Green = General, purple = Parent.",
        "Child back after 7 days or more: the binder asks why (Sick, Absent, Holiday or Other). Pick one. It draws a line on the graphs."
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
        "Focus and met steps: let the child try. Other steps: prompt.",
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
        "Close the app completely and open it again. The version number must be v2026-12-25-FS or newer (login page). An older version still uses the old rules.",
        "Supervisors can read every child, but change only their own cases. Directors can change every case.",
        "Log out on a shared device. The binder also signs you out once a day by itself (never during a session or while you type).",
        "Yellow \"Update ready\" button: finish what you are typing, then press it. The binder never reloads by itself.",
        "Red \"Save failed\" = NOT saved. Check the connection and press Save / End & Save again. The red message fades after 20 seconds; nothing on the screen is lost.",
        "Yellow bar \"This case was updated elsewhere\": press Reload now.",
        "Dates are written day.month.year (04.01.27)."
      ]
    },
    {
      "title": "SUPERVISION VISIT",
      "numbered": false,
      "lines": [
        "Pick the Type (1:1 Overlap / Clinic / School Observation) and press Start supervision.",
        "Make your changes, then \"Finish & Preview\" (on a phone: \"Finish\"). It counts your changes.",
        "Then press \"Print / Download PDF\". Only this sends the therapists the \"Supervisor updated this client\" notice; \"Close Without Printing\" does not.",
        "Working as the therapist: use the \"Cover as therapist\" panel (it has its own Hours box). On another supervisor's case (cover day) you can run a session but not change the program."
      ]
    },
    {
      "title": "PROGRAM AND TARGETS",
      "numbered": false,
      "lines": [
        "On each lesson row: tap the status pill to change status, Edit, or the \"...\" menu.",
        "First trial targets: \"Meet criteria\" in the blue banner moves the teaching step (you: any step; seniors: the next step only).",
        "Only supervisors and directors press \"Mastered\". \"Keep active\" hides Ready to master for 7 days.",
        "Tally targets: change the goal (Goal count and Per minutes) in Edit Target.",
        "Rating targets: when you make one, choose the scale (starts at 0 or 1, up to 5 numbers) and the mastery rating. Later you can change the labels and the mastery rating, not the scale."
      ]
    },
    {
      "title": "TASK ANALYSIS: THE FOCUS STEP",
      "numbered": false,
      "lines": [
        "You choose the step to teach: Program Edit, \"Focus step\". Tick one step, more than one, or \"All steps\". The binder never moves it. Forward, backward and total task are only labels.",
        "A step is met by the lesson's own mastery rule (Sessions in a row and Therapists). A blank changes nothing.",
        "Met steps are still tried without help every session. The other steps are prompted; those results do not count toward \"met\".",
        "Blue \"criteria met\": press \"Choose focus step\". Seniors can move the focus to the next step only.",
        "Yellow \"may be lost\" (a met step, 3 sessions in a row not correct): only you decide. \"Focus on it again\" teaches it from 0. \"Keep as met\" leaves it.",
        "Ready to master needs two things: every step met, then every step correct in the same session, for the lesson's number of sessions in a row and therapists. Then you press Mastered."
      ]
    },
    {
      "title": "EDITS AND PHASE LINES",
      "numbered": false,
      "lines": [
        "Lesson, SD, target and behaviour plan: Edit, change the words, Save. If a save fails, the box stays open with your words.",
        "Tick \"Draw a phase line\" when the change can affect the score. Leave it un-ticked for a typo.",
        "A line starts the criteria count again, and a Ready to master target goes back to teaching. In Task Analysis the step counts go on.",
        "\"Changes\" (on the SD or the behaviour plan) lists every edit, old and new words. Add, move or remove a line there. Therapists see only the line.",
        "You can edit while a therapist is recording the same lesson: both changes are kept, and your Mastered or On hold stays."
      ]
    },
    {
      "title": "REPORTS",
      "numbered": false,
      "lines": [
        "Report tab = Progress Report, for parents, schools and doctors. Choose 4 weeks, 3 months, 6 months or your own dates, tick what to include, then \"Print / PDF\". It only reads the data.",
        "Read it before you share it: lesson names, target names and notes print as you typed them. \"General notes (staff)\" starts un-ticked.",
        "\"Day report\" button: by default notes, behaviour and only the lessons you changed that day, with no lesson graphs.",
        "Tick boxes add: Updated / All lessons with graphs, School Shadow, maintenance and stimuli, reinforcer list, toilet training.",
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
        "To change the plan text: Plan, then edit that part and Save (same phase line box as lessons).",
        "Plans made before 17 December: type the Goal value and Deadline again in Edit BIP."
      ]
    },
    {
      "title": "TOILET TRAINING",
      "numbered": false,
      "lines": [
        "Switch it on in Program Edit, \"Toilet training\".",
        "The interval box starts EMPTY: type it (we usually start at 30 minutes). Set the first trip time (optional), check-in only if the program has one, and after an accident: Keep the planned times or Restart from the accident.",
        "Stop hides the tab and keeps the data. Mastered removes the tab.",
        "You can add or fix trips on any past date, move a planned time (shows \"moved by\"), and delete a trip (it asks first).",
        "Write the Program notes and keep the toilet Reinforcer list."
      ]
    },
    {
      "title": "CASE INFO, COVER, BREAKS",
      "numbered": false,
      "lines": [
        "You can change date of birth and diagnosis (seniors can edit the rest of Case Info, not these two).",
        "Each medicine has a Started date. Reinforcers have a pencil to edit (needs a visit or session on the case).",
        "Cover days: case \"...\" menu, \"Give cover\", pick the person and tap the days. They can read the case 3 days before (you can change that) and record on the cover days.",
        "Breaks: case \"...\" menu, \"Breaks\" (sick / absent / holiday). They show as lines on the graphs. Therapists can add one; only you can delete it."
      ]
    },
    {
      "title": "ARCHIVES (use a computer)",
      "numbered": false,
      "lines": [
        "All three are in the case \"...\" menu. \"Make an archive file\": choose Everything for the routine archive. (1:1 only and School Shadow only are there too.)",
        "Open the file, check it, and move it to the CARE drive.",
        "\"Clean up from an archive file\" clears old records. With an Everything file you choose the part (1:1 or School) and the dates. Toilet: the last 14 days with trips stay.",
        "\"Load an archive back\" shows what is missing, and you tick what to bring back. It never replaces anything already in the binder."
      ]
    },
    {
      "title": "CLOSE A CASE (the child has left CARE, use a computer)",
      "numbered": false,
      "lines": [
        "Only the case supervisor or a director. Make sure nobody has this child open on another device.",
        "Case \"...\" menu, \"Close this case\". The case is locked and one file with everything is downloaded. Nothing is erased yet.",
        "Move the file to the CARE drive, then open it and check it.",
        "Press \"Finish closing\", choose the file from the drive, and type CLOSE. The case is then emptied. The file is the only copy.",
        "Closed cases are at the bottom of the client list; reopen one from its file. A case made by mistake with nothing recorded: a director or admin can delete it."
      ]
    },
    {
      "title": "SAY IT OUT LOUD",
      "numbered": true,
      "lines": [
        "Finish & Preview to end a visit.",
        "You choose the focus step. The binder never moves it.",
        "Seniors move to the next step; supervisors master.",
        "Real change = tick the phase line. Typo = no tick.",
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
        "Close the app completely and open it again. The version number must be v2026-12-25-FS or newer (login page). An older version still uses the old rules.",
        "You can read every child, but not record.",
        "Log out on a shared device. The binder also signs you out once a day by itself (never during a session or while you type).",
        "Yellow \"Update ready\" button: finish what you are typing, then press it. The binder never reloads by itself.",
        "Red \"Save failed\" = NOT saved. Check the connection and press Save / End & Save again. The red message fades after 20 seconds; nothing on the screen is lost.",
        "Yellow bar \"This case was updated elsewhere\": press Reload now.",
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
        "On the children's pages you can read, but not record. The Report tab and Program Edit are for supervisors and directors.",
        "Case \"...\" menu: change the supervisor, give cover, archives, delete a mistake case.",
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
        "\"Make an archive file\": choose Everything for the routine archive. (1:1 only and School Shadow only are there too.)",
        "Make and keep the archive file BEFORE Clean up. Clean up works from the file, asks you to type REMOVE, and keeps the newest 2 notes.",
        "With an Everything file, Clean up asks which part (1:1 or School) and which dates.",
        "Toilet data is included; Clean up keeps the last 14 days with trips.",
        "\"Load an archive back\" shows a list first and you tick what to bring back. It never overwrites what is in the binder."
      ]
    },
    {
      "title": "CLOSED AND MISTAKE CASES",
      "numbered": false,
      "lines": [
        "You cannot close a case. When a child leaves, the case supervisor or a director closes it. The archive file on the CARE drive is then the only copy: keep it safe.",
        "\"Delete a mistake case\" (case \"...\" menu) works only when nothing was ever recorded. It cannot be undone."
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
