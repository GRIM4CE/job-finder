# Worker

The Node process that turns job-alert email, and the jobs of a job board, into read and scored postings. It shares the database with the web app and works through the `task` table one task at a time: each tick takes the next due task and runs its handler.

`pnpm lint` fails when a task kind or a file here is missing from this page.

## From email to a scored posting

```mermaid
flowchart TD
  clock(["Every tick"]) -- "every 15 minutes" --> poll["poll_mail"]
  clock -- "once a day" --> close["close_silent_applications"]
  clock -- "once a week" --> names["suggest_skill_names"]
  clock -- "every 4 hours" --> check["check_himalayas"]
  check -- "each new job the free rules keep" --> sortJob["sort_board_job"]
  clock -- "every 4 hours" --> thread["check_hacker_news"]
  thread -- "each new post with a wanted word, and each still unsorted" --> sortJob
  clock -- "once a day" --> boards["check_company_boards"]
  boards -- "the newest new jobs the free rules keep, 200 at most" --> sortJob
  sortJob -- "added: a posting with its listing read" --> filter
  sortJob -- "left out" --> leftOut(["Not added"])
  start(["Worker starts"]) -- "stuck postings" --> read
  start -- "stuck postings" --> filter
  start -- "postings with no posted time" --> postedTime["read_posted_time"]
  start -- "bullets with no rating" --> rate["rate_bullets"]
  start -- "jobs not sorted under the filters" --> sort["sort_by_profile_filters"]

  poll -- "a new LinkedIn posting: a waiting listing" --> lookup["find_on_company_boards"]
  lookup -- "one row fits: read from the company's board" --> filter
  lookup -- "no answer from a board" --> read
  poll -- "any other new posting: a waiting listing" --> read["read_listing"]
  read -- "read, missing or gone" --> filter["filter_posting"]
  read -- "site refused: one more try, an hour on" --> read
  filter -- "every rule passed" --> deepRead["deep_read_posting"]
  deepRead -- "the read ended, however it ended" --> score["score_posting"]
  filter -- "filtered out" --> stop(["Not scored"])
  postedTime -- "site refused: one more try, an hour on" --> postedTime

  web(["Web app"]) -- "Retry on the page of a job skipped for the budget" --> read
  web -- "a newer bank copy pulled, or Retry on Improve your resume" --> rate
  web -- "a newer bank copy pulled, a new profile version, or Retry on About you" --> roles["suggest_roles"]
  web -- "a new profile version, a job saved, dismissed or brought back, or Retry" --> sort
  savedRead -- "done" --> sort
  deepRead -- "done, of a saved posting" --> sort
  sort -- "25 sorted and more left" --> sort
  web -- "Score on a card, or a new profile version" --> score
  web -- "Retry on the job page" --> deepRead
  web -- "Save on a card or the job page" --> savedRead["read_saved_posting"]
  savedRead -- "no score is queued" --> readAgain(["The save read is in use"])
  savedRead -- "a resume waits for the read" --> build["build_resume"]
  web -- "Build resume on the Resume tab, with a save read done" --> build
  build -- "built: a Saved job moves" --> reviewing(["Reviewing"])
  build -- "built" --> review["review_resume"]
  web -- "Retry on the Review card" --> review
  web -- "Read on the replace page or pop-up, or Read this one" --> ownerRead["read_owner_listing"]
  ownerRead -- "read: a job never filtered" --> filter
  ownerRead -- "read: any other job" --> deepRead
```

`filter_posting` also asks Jev, of a posting no rule filtered out, whether it is an agency's and whether it is a contract job. The two are asked apart and stored with the verdicts. One that fails, or is over the budget, stores no mark and holds nothing back.

`read_owner_listing`, `read_listing` and `read_posted_time` keep a gap between reads of one site, so a site that limits requests is not asked too often. A site that refuses a page is paused for 15 minutes, or for as long as it asks, up to an hour. A link the owner gave is still read during a pause. Handlers are safe to run twice. `deep_read_posting` does not read a description under 700 characters: it stores a `too_short` read and makes no call, from Retry too. The score waits for the read: the read's task queues it however the read ended, done, failed, over the budget or too short, after the second check of what could rule the owner out. Until then the posting's score shows as waiting.

## A LinkedIn alert's job

`find_on_company_boards` looks for each new job of a LinkedIn alert in the collection of company boards before LinkedIn is asked for its page. One pass serves every such job that is waiting with no try, and a row counts however long ago it was first seen. When exactly one row has the job's company and title, and does not name only countries other than the home, the job is read from that company's board and the row's address becomes its posting link. With more than one such row, the newest five are kept in `board_fit` for the owner to choose from until the job is read. With no such row, more than one, or a board that says the job is gone or gives no answer, `read_listing` is queued instead, and so it is for every job when the collection cannot be read or is out of date. A start of the worker leaves a waiting listing with no try and no error to a look-up that is queued or running.

## Jobs from a board

A board is a source of jobs other than alert email: Himalayas, the monthly hiring thread on Hacker News and companies' own career boards. `check_himalayas` searches it for the roles and then the technologies wanted, narrowed to the home country of the resume bank. With no picks or no bank copy it asks nothing. It drops a job that is old, volunteer work, of an unwanted title, paid too little or one the app has, and stores each other one in `board_job`, which keeps it from being sorted twice. A search that fails keeps what was found and is tried again.

A dismissed job comes back from a board under a new link, when it was posted after it was dismissed. Himalayas gives no posted time, so there it comes back once 30 days have passed. One the owner asked never to see again does not come back from a board or an alert.

`check_hacker_news` reads the newest thread titled "Ask HN: Who is hiring?" and keeps each top-level post of the last 7 days that holds a wanted word of the title rules, as `board_job` with its text alone. It asks nothing with no picks or no bank copy. It then queues a new sort for every post of the last 7 days that is still waiting or failed and has no sort queued. A read that fails, or a search with no hiring thread, stores nothing and is tried again.

`check_company_boards` reads a public collection of the jobs on companies' own boards, every company in it. It asks nothing with no picks or no bank copy. Its files are read one at a time, unzipped and cut into rows as they arrive, so none is held whole. A row is kept when it was first seen in the last 3 days, is on Greenhouse, Lever, Ashby or Workable, is not a recruiter's, has a wanted title and a link that board can be asked about, and does not name only countries other than the home. Once every file is read, the newest kept jobs not stored before go into `board_job`, 200 at most, with no text. A collection that cannot be read, or was last updated over 3 days ago, stores nothing and is tried again.

`sort_board_job` first asks a company's board for its job: the title, company, place, pay, text and posted time, which are written over what the collection said, so the board is asked once. A job the board does not have is left out. The title and pay rules then run on it. A board that gives any other answer, or none in time, fails the task, and after the last try the job is failed, with no text to judge.

`sort_board_job` has Claude Haiku 5.5 sort one job, in one call, after asking a Himalayas job's page whether the job is gone. A job sorted in becomes a posting with its board and a listing already read, so the filter and the score take it as they take any other. Over the budget, and after the last failed try, it is added unsorted.

A Hacker News post can name several roles, so its one call splits it into them and sorts each. The title and pay rules then run on each role, and each role that passes, and that the app does not have, becomes a posting with the post's link and text. Only the model knows the roles, so over the budget the post stays waiting and after the last failed try it is failed, both for the next check to queue again.

Every board's tasks come after every task of a job from an alert, so no job from an alert waits behind them. `JOB_BOARD_CLIENT` set to `fake` asks no board: the fake reads what `JOB_BOARD_FAKE_PATH` holds.

## The profile a score reads

`score_posting` writes the owner's side of the prompt from the newest profile version and the newest copy of the resume bank: what they picked, then the facts of the resume. It is not stored. A version saved before the picks is scored from its long text. With picks and no bank copy the task fails: it is tried again, and after its last try the job shows no score.

`score_posting` stores the start of its prompt, up to the posting, in Anthropic's prompt cache when another score is due, or when the last one used the cache less than 4 minutes ago ([`score-cache.ts`](score-cache.ts)). A score alone is sent without it, because storing costs more than sending once. No job waits for another.

## Suggested roles

`suggest_roles` has Claude Opus 5.6 suggest kinds of role from the profile a score reads and the dismissed roles. It is queued, unless one is queued already, when a newer copy of the resume bank is pulled and when a new profile version is saved, each in the transaction of its cause, and only while there is a copy, the newest version has picks and the newest copy has no suggestions. With any of those gone by its turn it makes no call. Over the budget it makes none either, until Retry on About you, which runs past it. A call that fails, or an answer that leaves no role, is tried again.

## Skill names to add

Once a week `suggest_skill_names` sends the asks named "other", from each posting's read in use and the reads of the last 56 days, to Claude Opus 5.6, which groups those that ask for the same skill. Each group with asks from two postings or more is saved as one suggested name, which App quality lists. With such asks from fewer than two postings, or over the budget, it makes no call.

## Rating the bank's bullets

Pulling a newer copy of the resume bank queues `rate_bullets`, in the transaction that adds it, and so does a start of the worker with a rating missing. Claude Opus 5.6 compares the bullets with the names of the skill list, in one call, for the pairs of a name and a wording that have no rating, and saves them all or none. With no copy, or nothing missing, it makes no call, and over the budget none either, until Retry on Improve your resume, which runs past it. A call that fails, or an answer that cannot be used, is tried again.

## Sorting the jobs under the profile's filters

The roles wanted and the industries preferred of the newest profile version are the filters of Improve your resume. `sort_by_profile_filters` is queued, unless one is queued already, when a profile version is saved, a job is saved, dismissed or brought back, or a done read of a saved posting is stored, each in the transaction of its cause, and at a start of the worker with something to do. A run stores a new set of filters when the two lists differ from the newest set's, then has Claude Haiku 5.5 sort each counted posting that has no answer for its text under that set, one call a posting, the newest posting first. A set is ready, and shown, once every counted posting is sorted under it. A run stores 25 answers at most and queues itself again for the rest. A call that fails, or an answer that cannot be used, passes to the next posting: the run throws at the fifth, or at its end when any failed. Over the budget it makes no further call, until Retry on Improve your resume, which runs past it. With both lists emptied the set is empty and ready at once, with no call.

## A saved posting

Saving a job queues `read_saved_posting`, in the transaction that saves it. Claude Opus 5.6 reads the posting again, Jev checks that read's knockouts, and a done read is saved with how it differs from the first read of the same text. It is then the one in use. It is taken ahead of `filter_posting`, so it can come before the first read, which still runs. It writes nothing for a posting that is not saved, is dismissed or has no text. A description under 700 characters gets a `too_short` read, and over the budget an `over_budget` one, with no call. A save read that is not done changes nothing on the read's screens.

## A resume

Saving a job with a bank copy pulled also adds a `resume` row, in the same transaction, and so does "Build resume". It waits for the save read of the posting's text: `read_saved_posting` is what gets queued, and it queues `build_resume` once the read and its check are done. With that read already done, `build_resume` is queued at once. A read that is over the budget, too short or failed ends the waiting build the same way.

`build_resume` first has Claude Opus 5.6 grade the bank copy's bullets against the read's duty and people asks, in one call, for the bullets that lack a grade for one of them, and saves every grade before it goes on ([`bullet-grading-step.ts`](bullet-grading-step.ts)). Asks only mentioned and technologies are not sent, and with nothing to grade there is no call. Over the budget the build is skipped; a call that fails, or an answer that cannot be used, is tried again. It then picks the bullets by rule and writes the words, and then makes the resume's PDF in a command of its own ([`resume-pdf-step.ts`](resume-pdf-step.ts)). The command reads its PDF back and compares it with the resume. A missing font, a line too wide for the page or a PDF that reads back differently fails the build at once, and the last writes the resume's id and the place to the log; a command that gives no result is tried again. A built resume moves a Saved job to Reviewing when it is the job's first. The grading and the picking are in [`resume-building`](../../packages/resume-building), and the PDF in [`resume-pdf`](../../packages/resume-pdf).

A build that ends built queues `review_resume`, in the transaction that stores it. Claude Opus 5.6 reads the posting's text beside the resume's summary, bullets and skills, and code keeps the comments that name something sent, or a word of the posting that the resume lacks, at most six ([`resume-building`](../../packages/resume-building)). Over the budget the review is skipped, and a posting with no text fails it, both with no call. A call that fails, or an answer that cannot be used, is tried again. A review never changes the resume.

## A replaced posting

The owner types the new text, or gives a link to a better posting.

When the owner types a posting's title, company and description over it, the web app saves the text and queues what comes next past the monthly allowance: `filter_posting` for a job never filtered, else `deep_read_posting`. The filter, the read and the score take the description from [`posting-text.ts`](posting-text.ts). `read_listing` leaves such a posting alone, and a `score_posting` task that starts while its filter or read is queued or running ends without a call: the end of the read queues the score, which is written over the old one.

A link is read by `read_owner_listing`, which comes right after `poll_mail` because the owner is waiting on the replace page or in its pop-up. A link to a job on a company's board, which is a kept row's or one on the board's own site, is read from that board: no page is fetched, Claude is not asked, and the job keeps its title and company. A Greenhouse job shown on a company's own site is not one, since its link names no account. Any other link is read as a page, as an alert's listing is read, by the reader in code for a site that has one and else with Claude, past the allowance. It tries once: a refused or gone page, a failed call, an answer that cannot be used and a page with no description all leave the link marked missing, and the replace page and the pop-up then offer the form. A page that gives a description is saved as typed text is, with the title and company the page states, and the posting link goes to it. The handler looks at the row again before Claude's call and in the transaction that writes, so a posting typed or a link given during the read is never written over.

## Tasks

The order is the order in which due tasks are taken, set in [`worker.ts`](worker.ts).

| Task kind                   | Handler                                                                                                                                                                            | Uses                                                                                                  | Queued by                                                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `poll_mail`                 | [`poll-mail-handler.ts`](poll-mail-handler.ts), with [`read-message.ts`](read-message.ts)                                                                                          | `gmail-client`                                                                                        | [`tick.ts`](tick.ts), every 15 minutes                                                                                        |
| `read_owner_listing`        | [`read-owner-listing-handler.ts`](read-owner-listing-handler.ts)                                                                                                                   | `job-posting-client` or `company-board-client`, `anthropic-client` when Claude reads the page         | `owner-listing-queries.ts` in the database, on the web app's Read or Read this one                                            |
| `read_saved_posting`        | [`read-saved-posting-handler.ts`](read-saved-posting-handler.ts), with [`posting-read-step.ts`](posting-read-step.ts) and [`knockout-check-step.ts`](knockout-check-step.ts)       | `posting-reading`, `anthropic-client`, `typesafe-client`, `portfolio-client`                          | `save-posting.ts` in the database, on the web app's Save                                                                      |
| `build_resume`              | [`build-resume-handler.ts`](build-resume-handler.ts), with [`bullet-grading-step.ts`](bullet-grading-step.ts) and [`resume-pdf-step.ts`](resume-pdf-step.ts)                       | `resume-building`, `resume-pdf`, `anthropic-client`, `posting-reading`, `portfolio-client`            | `resume-queries.ts` in the database: by `read_saved_posting`, or on Save or Build resume with the read done                   |
| `review_resume`             | [`review-resume-handler.ts`](review-resume-handler.ts)                                                                                                                             | `resume-building`, `anthropic-client`                                                                 | `resume-queries.ts` in the database, when a build ends built; `review-finding-queries.ts`, on the web app's Retry             |
| `filter_posting`            | [`filter-posting-handler.ts`](filter-posting-handler.ts), with [`agency-mark.ts`](agency-mark.ts), [`contract-mark.ts`](contract-mark.ts) and [`posting-mark.ts`](posting-mark.ts) | `posting-filter`, `typesafe-client`, `anthropic-client` for the budget                                | `listing-queries.ts` in the database, once a listing is read, missing or gone; the worker at start for a stuck posting        |
| `deep_read_posting`         | [`deep-read-posting-handler.ts`](deep-read-posting-handler.ts), with [`posting-read-step.ts`](posting-read-step.ts) and [`knockout-check-step.ts`](knockout-check-step.ts)         | `posting-reading`, `anthropic-client`, `typesafe-client`, `portfolio-client`                          | `deep-read-queries.ts` in the database: after a pass, or on the web app's Retry; a migration, once, for older saved jobs      |
| `score_posting`             | [`score-posting-handler.ts`](score-posting-handler.ts), with [`scoring-read.ts`](scoring-read.ts)                                                                                  | `posting-scoring`, `anthropic-client`, `posting-reading`, `portfolio-client`                          | `score-queries.ts` in the database: after a posting's read ends, on the owner's request, or after a new profile version       |
| `suggest_roles`             | [`suggest-roles-handler.ts`](suggest-roles-handler.ts)                                                                                                                             | `posting-scoring`, `anthropic-client`, `portfolio-client`                                             | `suggested-role-queries.ts` in the database, on a newer copy or a new profile version; the web app's Retry                    |
| `rate_bullets`              | [`rate-bullets-handler.ts`](rate-bullets-handler.ts)                                                                                                                               | `resume-building`, `anthropic-client`, `portfolio-client`                                             | `bank-version-queries.ts` in the database, on a newer copy; the worker at start; the web app's Retry                          |
| `sort_by_profile_filters`   | [`sort-by-profile-filters-handler.ts`](sort-by-profile-filters-handler.ts)                                                                                                         | `posting-reading`, `anthropic-client`                                                                 | `profile-filter-task.ts` in the database, on each cause above; the worker at start; the web app's Retry                       |
| `find_on_company_boards`    | [`find-on-company-boards-handler.ts`](find-on-company-boards-handler.ts)                                                                                                           | `company-board-client`, `portfolio-client`                                                            | `record-parsed-postings.ts` in `gmail-client`, for a new posting of a LinkedIn alert                                          |
| `read_listing`              | [`read-listing-handler.ts`](read-listing-handler.ts), with [`listing-retries.ts`](listing-retries.ts); each try is kept in `listing_try`                                           | `job-posting-client`, `anthropic-client` when Claude reads the page                                   | `record-parsed-postings.ts` or `find_on_company_boards` for a new posting; the web app's Retry; the worker at start, if stuck |
| `read_posted_time`          | [`read-posted-time-handler.ts`](read-posted-time-handler.ts)                                                                                                                       | `job-posting-client`                                                                                  | The worker at start, for a posting whose posted time is not known                                                             |
| `check_himalayas`           | [`check-himalayas-handler.ts`](check-himalayas-handler.ts)                                                                                                                         | `himalayas-client`, `posting-sorting`, `posting-filter`, `portfolio-client`                           | [`tick.ts`](tick.ts), every 4 hours                                                                                           |
| `check_hacker_news`         | [`check-hacker-news-handler.ts`](check-hacker-news-handler.ts)                                                                                                                     | `hacker-news-client`, `posting-sorting`, `portfolio-client`                                           | [`tick.ts`](tick.ts), every 4 hours                                                                                           |
| `sort_board_job`            | [`sort-board-job-handler.ts`](sort-board-job-handler.ts)                                                                                                                           | `posting-sorting`, `anthropic-client`, `himalayas-client`, `company-board-client`, `portfolio-client` | `board-job-queries.ts` in the database, when a check stores a job or queues a post again                                      |
| `close_silent_applications` | [`close-silent-applications-handler.ts`](close-silent-applications-handler.ts)                                                                                                     | The database only                                                                                     | [`tick.ts`](tick.ts), once a day                                                                                              |
| `suggest_skill_names`       | [`suggest-skill-names-handler.ts`](suggest-skill-names-handler.ts)                                                                                                                 | `posting-reading`, `anthropic-client`                                                                 | [`tick.ts`](tick.ts), once a week                                                                                             |
| `check_company_boards`      | [`check-company-boards-handler.ts`](check-company-boards-handler.ts)                                                                                                               | `company-board-client`, `portfolio-client`                                                            | [`tick.ts`](tick.ts), once a day                                                                                              |

A task that throws is tried again later, and after its last try it fails. Nine then run a failure step, so a crash never hides a job or leaves the replace page or its pop-up reading for good: a failed `read_owner_listing` marks the link missing, unless the task of a later link is still open, a failed `read_listing` marks the listing missing, which puts the posting in Unverified with no more tries, a failed `filter_posting` passes each rule it had no answer for, and a failed `deep_read_posting` stores a failed read, so the job page says that the job could not be read, and queues the score. It stores none when the posting has a done first read: then only the second check of what could rule the owner out was lost, the warnings of the read still show, and the score is queued all the same. A failed `read_saved_posting` stores a failed save read, unless a done one is there, and ends the build that waits for it; with a done one the build goes on. A failed `build_resume` leaves its resume failed, and a failed `review_resume` leaves its review failed and the resume built. A failed `sort_board_job` adds its job unsorted, unless the app has it by then; one with no text is failed instead. A failed `find_on_company_boards` queues the LinkedIn read of every job it still serves.

## Other files

| File                                               | Holds                                                                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [`worker.ts`](worker.ts)                           | The entry point: settings, the handlers in order, and `run`, `once` or `until-idle`                        |
| [`reset-sign-in.ts`](reset-sign-in.ts)             | The command for a lost passkey: deletes every passkey and session                                          |
| [`board-rules.ts`](board-rules.ts)                 | What the boards' tasks share: whether there is anyone to check for, and the pay rule before a job is added |
| [`score-cache.ts`](score-cache.ts)                 | When a score stores the start of its prompt in Anthropic's prompt cache                                    |
| [`worker-loop.ts`](worker-loop.ts)                 | The loop of ticks, and stopping between two tasks on a signal                                              |
| [`tick.ts`](tick.ts)                               | One tick: schedule the timed tasks, take the next due one, run it, record how it ended                     |
| [`worker-settings.ts`](worker-settings.ts)         | Reading and checking the environment variables                                                             |
| [`site-gap.ts`](site-gap.ts)                       | The gap between two reads of one site, and the pause after a refusal, kept in memory                       |
| [`posting-text.ts`](posting-text.ts)               | The text the filter, the read and the score take: what the owner typed, else the listing's                 |
| [`listing-row-details.ts`](listing-row-details.ts) | Turning a stored listing back into the details the filter and the score read                               |
| [`posting-read-step.ts`](posting-read-step.ts)     | What the first read and the save read do the same: the text they take and the row each ends in             |
| [`posting-task.ts`](posting-task.ts)               | Reading the posting id and the budget flag from a task's payload, the flag for others too                  |
| [`resume-task.ts`](resume-task.ts)                 | Reading the resume id and the budget flag from a task's payload, for the tasks of a resume                 |
| [`seed/`](seed)                                    | `pnpm seed`: a database of invented data, made by putting fixture emails through the handlers              |

## Adding a task

Name its kind in the database package next to the queries that queue it, write its handler here, add it to the handlers in `worker.ts` where its turn should come, and add a row to the tasks above.
