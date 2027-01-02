# Database

The app's one SQLite file, read through Node's built-in `node:sqlite` with no ORM. The tables come from the numbered SQL files in [`migrations/`](migrations), which run in order when the web app or the worker starts. The code that reads and writes them is in [`src/`](src), one file per area of data.

`pnpm lint` fails when a table in the schema or a file in `src/` is missing from this page.

## How the tables connect

Only the tables that refer to another are drawn. `company_agency` matches postings by `company_key`, not by a foreign key.

```mermaid
erDiagram
  passkey ||--o{ session : "signs in"
  mail_account ||--o{ email_message : "receives"
  email_message |o--o{ sighting : "mentions"
  posting ||--o{ sighting : "seen as"
  posting ||--o| listing : "read from its site"
  posting ||--o{ listing_try : "page asked for"
  posting ||--o{ board_fit : "fits on a company's board"
  posting ||--o| owner_listing : "replaced by the owner"
  posting ||--o| agency_check : "marked"
  posting ||--o| contract_check : "marked"
  posting }o..o| company_agency : "company_key"
  posting ||--o{ filter_verdict : "filtered"
  posting ||--o{ score : "scored"
  posting ||--o{ deep_read : "read for what it asks"
  deep_read ||--o{ ask : "asks"
  deep_read ||--o| read_comparison : "compared with the read before it"
  posting ||--o{ knockout_check : "checked a second time"
  posting ||--o{ model_call : "costs"
  posting ||--o| saved_job : "saved as"
  profile_version ||--o| profile_filter_set : "asks for"
  profile_filter_set ||--o{ posting_filter_match : "sorts into"
  posting ||--o{ posting_filter_match : "belongs to"
  saved_job ||--o{ status_event : "history"
  profile_version |o--o{ filter_verdict : "judged against"
  profile_version ||--o{ score : "judged against"
  saved_job ||--o{ resume : "resume built"
  bank_version ||--o{ resume : "built from"
  bank_version ||--o{ suggested_role : "suggests"
  deep_read |o--o{ resume : "built from"
  bank_version ||--o{ bank_bullet : "first seen in"
  resume ||--o| resume_layout : "laid out as"
  resume ||--o{ resume_bullet : "picked"
  bank_bullet ||--o{ resume_bullet : "wording"
  ask |o--o{ resume_bullet : "picked for"
  resume ||--o{ resume_ask : "covers"
  resume ||--o{ resume_top_gap : "lacks at its top"
  ask |o--o{ resume_top_gap : "missing for"
  bank_bullet |o--o{ resume_top_gap : "could carry"
  resume ||--o{ review_finding : "commented on"
  bank_bullet |o--o{ review_finding : "about"
  resume ||--o{ owner_note : "noted by the owner"
  bank_bullet |o--o{ owner_note : "about"
  review_archive |o--o{ review_finding : "archived in"
  review_archive |o--o{ owner_note : "archived in"
  resume ||--o{ sent_resume : "sent as"
  status_event ||--o| sent_resume : "sent with"
  ask ||--o{ resume_ask : "covered by"
  ask ||--o{ bullet_grade : "graded for"
  bank_bullet ||--o{ bullet_grade : "graded"
  bank_bullet ||--o{ skill_rating : "rated"
```

## Tables

| Table                  | A row is                                                                                                                                                 | Written by                                                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `passkey`              | One of the owner's passkeys                                                                                                                              | [`access/passkey-queries.ts`](src/access/passkey-queries.ts)                                                               |
| `session`              | A signed-in browser                                                                                                                                      | [`access/session-queries.ts`](src/access/session-queries.ts), [`access/passkey-queries.ts`](src/access/passkey-queries.ts) |
| `webauthn_challenge`   | A passkey prompt waiting for its answer. Stands alone                                                                                                    | [`access/webauthn-challenge-queries.ts`](src/access/webauthn-challenge-queries.ts)                                         |
| `device_invite`        | A link that lets another device add a passkey. Stands alone                                                                                              | [`access/device-invite-queries.ts`](src/access/device-invite-queries.ts)                                                   |
| `mail_account`         | The connected Gmail account, one row at most                                                                                                             | [`mail/mail-account-queries.ts`](src/mail/mail-account-queries.ts)                                                         |
| `oauth_state`          | A Gmail connection in progress. Stands alone                                                                                                             | [`mail/oauth-state-queries.ts`](src/mail/oauth-state-queries.ts)                                                           |
| `email_message`        | A job-alert email that was read                                                                                                                          | [`mail/email-message-queries.ts`](src/mail/email-message-queries.ts)                                                       |
| `task`                 | A piece of work queued for the worker. Stands alone; `payload` names its posting                                                                         | [`mail/task-queries.ts`](src/mail/task-queries.ts), [`jobs/listing-queries.ts`](src/jobs/listing-queries.ts)               |
| `posting`              | A job. One posted again is a second posting with the same `canonical_key`                                                                                | [`jobs/posting-queries.ts`](src/jobs/posting-queries.ts)                                                                   |
| `board_job`            | One job a board listed that passed the title rules, which keeps it from being sorted twice. Stands alone. The `sort_board_job` task's kind is here too   | [`jobs/board-job-queries.ts`](src/jobs/board-job-queries.ts)                                                               |
| `sighting`             | One time a posting turned up, in an email or elsewhere                                                                                                   | [`jobs/sighting-queries.ts`](src/jobs/sighting-queries.ts)                                                                 |
| `listing`              | What the posting's own page, or its company's board, said: open or closed, pay, location, description. `company_board_url` is the board's address        | [`jobs/listing-queries.ts`](src/jobs/listing-queries.ts), [`jobs/posted-time-queries.ts`](src/jobs/posted-time-queries.ts) |
| `listing_try`          | One answer to a request for a job's page: the site, which try it was and how it ended. Only added                                                        | [`jobs/listing-try-queries.ts`](src/jobs/listing-try-queries.ts)                                                           |
| `owner_listing`        | The posting the owner replaced: the text they typed or that was read from their link, used over the listing's. One row, overwritten                      | [`jobs/owner-listing-queries.ts`](src/jobs/owner-listing-queries.ts)                                                       |
| `board_fit`            | One job on a company's board that fits an unread posting, kept when more than one fits, for the owner to choose from                                     | [`jobs/board-fit-queries.ts`](src/jobs/board-fit-queries.ts)                                                               |
| `agency_check`         | The app's mark that one posting is an agency's                                                                                                           | [`jobs/agency-queries.ts`](src/jobs/agency-queries.ts)                                                                     |
| `company_agency`       | The owner's choice that a company is or is not an agency. Wins over `agency_check`                                                                       | [`jobs/agency-queries.ts`](src/jobs/agency-queries.ts)                                                                     |
| `contract_check`       | The app's mark that one posting is a contract job                                                                                                        | [`jobs/contract-queries.ts`](src/jobs/contract-queries.ts)                                                                 |
| `search_setting`       | The owner's Hide agencies and Hide contracts switches, one row at most. Stands alone                                                                     | [`jobs/search-setting-queries.ts`](src/jobs/search-setting-queries.ts)                                                     |
| `list_sort`            | The order the owner last picked for a list of jobs, a row for Search and for each stage. Stands alone                                                    | [`jobs/list-sort-queries.ts`](src/jobs/list-sort-queries.ts)                                                               |
| `profile_version`      | One saved version of the owner's profile, with what they picked on About you. Never changed or deleted                                                   | [`profile/profile-version-queries.ts`](src/profile/profile-version-queries.ts)                                             |
| `suggested_role`       | A kind of role Claude suggested from one copy of the resume bank, and why. Never changed. The `suggest_roles` task's kind and queueing are here too      | [`profile/suggested-role-queries.ts`](src/profile/suggested-role-queries.ts)                                               |
| `dismissed_role`       | A suggested role the owner dismissed, in any letter case once. Remove in Settings deletes it. Stands alone                                               | [`profile/suggested-role-queries.ts`](src/profile/suggested-role-queries.ts)                                               |
| `profile_filter_set`   | The roles wanted and industries preferred of one profile version, as filters, and when every counted posting was sorted under them                       | [`profile/profile-filter-queries.ts`](src/profile/profile-filter-queries.ts)                                               |
| `posting_filter_match` | The filters of one set that one posting belongs to, and the hash of the text that was sorted                                                             | [`profile/profile-filter-queries.ts`](src/profile/profile-filter-queries.ts)                                               |
| `owner_contact`        | The owner's phone number, one row at most, for the head of a resume. Given to no model. Stands alone                                                     | [`profile/owner-contact-queries.ts`](src/profile/owner-contact-queries.ts)                                                 |
| `technology_pair`      | What one technology counts for, a proof or close to it, as the owner added it. Stands alone                                                              | [`resumes/technology-rule-queries.ts`](src/resumes/technology-rule-queries.ts)                                             |
| `term_swap`            | Two spellings the owner says are the same. Stands alone                                                                                                  | [`resumes/technology-rule-queries.ts`](src/resumes/technology-rule-queries.ts)                                             |
| `filter_verdict`       | One filter rule's answer for a posting: closed, pay or location                                                                                          | [`jobs/filter-verdict-queries.ts`](src/jobs/filter-verdict-queries.ts)                                                     |
| `score`                | A posting's three scores against one profile version                                                                                                     | [`jobs/score-queries.ts`](src/jobs/score-queries.ts)                                                                       |
| `deep_read`            | One read of a posting for what it asks: done, too short, over the budget or failed. Its kind is `arrival`, or `save` for the second read a save asks for | [`jobs/deep-read-queries.ts`](src/jobs/deep-read-queries.ts)                                                               |
| `ask`                  | One thing a done read found the posting asks for                                                                                                         | [`jobs/deep-read-queries.ts`](src/jobs/deep-read-queries.ts)                                                               |
| `knockout_check`       | What a second model found in one text of a posting, for one kind of read, about what could rule the owner out                                            | [`jobs/knockout-check-queries.ts`](src/jobs/knockout-check-queries.ts)                                                     |
| `read_comparison`      | How many must-haves and knockouts a save read found that the read before it had not                                                                      | [`jobs/read-comparison-queries.ts`](src/jobs/read-comparison-queries.ts)                                                   |
| `model_call`           | One call to a model: its tokens, those of the prompt cache too, and its cost                                                                             | [`models/model-call-queries.ts`](src/models/model-call-queries.ts)                                                         |
| `saved_job`            | A posting the owner saved or dismissed, its current status, and whether it may come back                                                                 | [`jobs/saved-job-queries.ts`](src/jobs/saved-job-queries.ts)                                                               |
| `status_event`         | One change of a saved job's status. Never changed or deleted                                                                                             | [`jobs/saved-job-queries.ts`](src/jobs/saved-job-queries.ts)                                                               |
| `weekly_goal`          | The owner's weekly application goal, one row at most. Stands alone                                                                                       | [`analytics/weekly-goal-queries.ts`](src/analytics/weekly-goal-queries.ts)                                                 |
| `posting_reader`       | Which model reads postings as they arrive, one row at most. Stands alone                                                                                 | [`jobs/posting-reader-queries.ts`](src/jobs/posting-reader-queries.ts)                                                     |
| `suggested_skill_name` | A name suggested by one weekly run for asks that fit none on the skill list, and the ids of those asks. Never changed or deleted                         | [`analytics/suggested-skill-name-queries.ts`](src/analytics/suggested-skill-name-queries.ts)                               |
| `bank_version`         | A copy of the resume file, kept when it is the first or its version is newer than the one before. Never changed or deleted. Stands alone                 | [`bank/bank-version-queries.ts`](src/bank/bank-version-queries.ts)                                                         |
| `bank_source`          | The resume file's address, one row at most. Stands alone                                                                                                 | [`bank/bank-source-queries.ts`](src/bank/bank-source-queries.ts)                                                           |
| `bank_bullet`          | One wording of one bank bullet, added the first time a build meets it. It keeps the copy it was first seen in                                            | [`resumes/bullet-grade-queries.ts`](src/resumes/bullet-grade-queries.ts)                                                   |
| `bullet_grade`         | How well one wording shows one duty or people ask, as a model judged it. Never changed                                                                   | [`resumes/bullet-grade-queries.ts`](src/resumes/bullet-grade-queries.ts)                                                   |
| `skill_rating`         | How well one wording shows one name of the skill list, as a model judged it. Never changed. The `rate_bullets` task and its queueing are here too        | [`resumes/skill-rating-queries.ts`](src/resumes/skill-rating-queries.ts)                                                   |
| `resume`               | One build of a saved job's resume and the state of its review, with its words and its PDF once built                                                     | [`resumes/resume-queries.ts`](src/resumes/resume-queries.ts)                                                               |
| `resume_layout`        | The lines a built resume's PDF broke its text into, and the sizes it drew smaller. Written once, with the PDF                                            | [`resumes/resume-layout-queries.ts`](src/resumes/resume-layout-queries.ts)                                                 |
| `resume_bullet`        | One bullet a built resume picked for the page, or one that came close and missed it, with how its brackets were settled                                  | [`resumes/resume-queries.ts`](src/resumes/resume-queries.ts)                                                               |
| `resume_ask`           | How well a built resume covers one ask of the posting                                                                                                    | [`resumes/resume-queries.ts`](src/resumes/resume-queries.ts)                                                               |
| `resume_top_gap`       | One thing the top of a built resume lacks, such as a result line for an ask. Written once, with the resume                                               | [`resumes/top-gap-queries.ts`](src/resumes/top-gap-queries.ts)                                                             |
| `review_finding`       | One comment a model made on a built resume: its kind, what it is about and a note. Only `archive_id`, the batch it is archived in, changes               | [`resumes/review-finding-queries.ts`](src/resumes/review-finding-queries.ts)                                               |
| `owner_note`           | One note the owner wrote on a built resume, its summary or a bullet. Added and removed, and only `archive_id` changes. Given to no model                 | [`resumes/owner-note-queries.ts`](src/resumes/owner-note-queries.ts)                                                       |
| `review_archive`       | One "Archive all" on App quality's resume reviews: when it was pressed. The comments and notes in it name it in `archive_id`. Restore deletes it         | [`resumes/review-archive-queries.ts`](src/resumes/review-archive-queries.ts)                                               |
| `sent_resume`          | The resume sent with one move to Applied, and its phone number. Never changed or deleted                                                                 | [`resumes/sent-resume-queries.ts`](src/resumes/sent-resume-queries.ts)                                                     |
| `cleared_skill`        | A skill the owner cleared from Improve your skills, and when. One row for a skill: a later press moves the time. Stands alone                            | [`resumes/growth-queries.ts`](src/resumes/growth-queries.ts)                                                               |
| `schema_migration`     | One migration that has run                                                                                                                               | [`migration-runner.ts`](src/migration-runner.ts)                                                                           |

## Files that work across tables

These read across several tables for one screen or one task, or work on the rows of one. The three that change data do it through the files above, but for `never_show_at` of a saved job, which `dismissal-queries.ts` sets itself.

| File                                                                                         | Does                                                                                    |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [`jobs/change-mark-queries.ts`](src/jobs/change-mark-queries.ts)                             | Reads the mark an open page of jobs compares to know it changed                         |
| [`jobs/job-details-queries.ts`](src/jobs/job-details-queries.ts)                             | Reads the job page                                                                      |
| [`jobs/posting-read-columns.ts`](src/jobs/posting-read-columns.ts)                           | Says which read is in use and adds it to the list queries                               |
| [`jobs/board-lookup-queries.ts`](src/jobs/board-lookup-queries.ts)                           | Lists the alert jobs to look for on companies' boards, and stores a read from one       |
| [`jobs/add-board-posting.ts`](src/jobs/add-board-posting.ts)                                 | Adds a board's job as a posting, and says whether the app has the job already           |
| [`jobs/save-posting.ts`](src/jobs/save-posting.ts)                                           | Saves a job and starts its resume build, or queues the second read alone                |
| [`jobs/posting-text.ts`](src/jobs/posting-text.ts)                                           | The text a posting has to read: the owner's over the listing's                          |
| [`jobs/owner-text-rules.ts`](src/jobs/owner-text-rules.ts)                                   | Says in SQL what a description the owner typed changes                                  |
| [`jobs/posting-mark-queries.ts`](src/jobs/posting-mark-queries.ts)                           | Reads and stores one mark of the app's for a posting, for agencies and contracts        |
| [`jobs/company-application-queries.ts`](src/jobs/company-application-queries.ts)             | Reads earlier applications at the same company                                          |
| [`jobs/company-job-queries.ts`](src/jobs/company-job-queries.ts)                             | Lists the other scored jobs at the same company                                         |
| [`jobs/reposted-job-queries.ts`](src/jobs/reposted-job-queries.ts)                           | Reads whether an alert brings back a job posted again                                   |
| [`jobs/dismissal-queries.ts`](src/jobs/dismissal-queries.ts)                                 | Reads when a job was last dismissed, and dismisses one for good                         |
| [`jobs/silent-applications.ts`](src/jobs/silent-applications.ts)                             | Closes Applied jobs with no answer after 30 days                                        |
| [`jobs/stuck-posting-queries.ts`](src/jobs/stuck-posting-queries.ts)                         | Queues the missing step for postings that are stuck                                     |
| [`jobs/posting-ask-queries.ts`](src/jobs/posting-ask-queries.ts)                             | Lists what the saved jobs ask for, and the jobs counted, for Improve your resume        |
| [`jobs/unverified-posting-queries.ts`](src/jobs/unverified-posting-queries.ts)               | Reads the Unverified list on Search                                                     |
| [`analytics/application-history-queries.ts`](src/analytics/application-history-queries.ts)   | Reads each applied job's status history for Analytics                                   |
| [`analytics/application-counts.ts`](src/analytics/application-counts.ts)                     | Counts applications and status moves by week and by day                                 |
| [`analytics/application-outcomes.ts`](src/analytics/application-outcomes.ts)                 | Sorts a range's applications by what came of them                                       |
| [`analytics/job-page-read-counts.ts`](src/analytics/job-page-read-counts.ts)                 | Counts by week how many job pages each site let the app read, for App quality           |
| [`analytics/reading-quality-queries.ts`](src/analytics/reading-quality-queries.ts)           | Counts how well the posting reader reads, for App quality                               |
| [`analytics/suggested-skill-name-queries.ts`](src/analytics/suggested-skill-name-queries.ts) | Lists asks to group, suggested names and the counted asks they hold                     |
| [`resumes/growth-queries.ts`](src/resumes/growth-queries.ts)                                 | Lists what each saved job's newest built resume does not prove, for Improve your skills |
| [`resumes/near-bullet.ts`](src/resumes/near-bullet.ts)                                       | Finds the bullet of a built resume that comes nearest to an ask                         |
| [`resumes/resume-feedback-queries.ts`](src/resumes/resume-feedback-queries.ts)               | Lists the review's comments and the owner's notes for App quality                       |
| [`resumes/resume-pdf-queries.ts`](src/resumes/resume-pdf-queries.ts)                         | Reads a built resume's PDF, which no other read of a resume holds                       |

## Other files

| File                                                                       | Holds                                                           |
| -------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [`database-connection.ts`](src/database-connection.ts)                     | Opening the file, and the one connection the app shares         |
| [`change-signal.ts`](src/change-signal.ts)                                 | Sending and watching the file that says something was saved     |
| [`database-settings.ts`](src/database-settings.ts)                         | Reading `DATABASE_PATH`                                         |
| [`test-database.ts`](src/test-database.ts)                                 | A migrated in-memory database for tests                         |
| [`profile/profile-filter-task.ts`](src/profile/profile-filter-task.ts)     | The task that sorts the jobs under the filters, and queueing it |
| [`jobs/posting-limits.ts`](src/jobs/posting-limits.ts)                     | How old a posting may be and the lowest score on Matches        |
| [`profile/profile-picks.ts`](src/profile/profile-picks.ts)                 | The picks a profile version holds, and reading them             |
| [`jobs/saved-job-statuses.ts`](src/jobs/saved-job-statuses.ts)             | The saved-job statuses and which are in progress or ended       |
| [`jobs/listing-errors.ts`](src/jobs/listing-errors.ts)                     | The texts stored as a listing's `last_error`                    |
| [`jobs/unread-listing.ts`](src/jobs/unread-listing.ts)                     | Says which listing is unread                                    |
| [`resumes/stored-resume-content.ts`](src/resumes/stored-resume-content.ts) | Reading the words of a built resume as its row stores them      |

## Adding a table

Write the next numbered file in `migrations/`; never edit one that has run. Add its query file to `src/`, export it in `package.json`, give the table invented rows in the seed (`applications/worker/seed/`), and add a row to the tables above.
