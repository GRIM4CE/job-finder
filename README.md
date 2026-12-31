# Job Finder

A personal job-search app. It reads the job alerts in a Gmail inbox, scores each
posting against a profile, builds a resume for the ones worth applying to, and
tracks every application.

It runs on a private network for one person, so there is no public demo. The
screenshots show invented people, companies and jobs.

<p>
  <img src="documentation/screenshots/search-laptop.png" width="74%" alt="The Search list on a laptop: a sidebar counts the jobs at each stage, beside a column of job cards. Each card shows a title, company, summary and score, with Dismiss and Save buttons.">
  <img src="documentation/screenshots/search-phone.png" width="21.4%" alt="The same Search list on a phone, as one column of job cards.">
</p>

I designed and built it, using Claude.

## What it does

- **Reads job alerts.** Every 15 minutes it checks one Gmail label, with
  read-only access, and turns each alert into postings. It then reads the full
  listing on the job site.
- **Filters before it scores.** Closed jobs, low pay and the wrong location are
  dropped first. What the app can't tell counts as a pass, so a good job is not
  lost to a vague posting.
- **Scores what is left.** Claude compares each posting with the profile and
  gives it a score out of 100. Low scores go to a list of their own.
- **Shows what a job asks for.** Skills are sorted into critical, required and
  preferred. Anything that could rule you out, such as a license, is marked.
- **Builds a resume for each saved job.** It picks from bullets already written
  and lays them out as a PDF. Beside it, the app lists what the job asks for
  that the resume lacks.
- **Tracks applications.** Each job moves from saved to closed, and Analytics
  shows whether applying is turning into interviews.

<p>
  <img src="documentation/screenshots/resume-laptop.png" width="74%" alt="A job's Resume tab on a laptop: the built resume of a made-up person, beside a Gaps card that grades it and lists the required and preferred skills it is missing.">
  <img src="documentation/screenshots/analytics-phone.png" width="21.4%" alt="Analytics on a phone: progress toward a weekly goal, and a graph of applications sent, live interviews and rejections.">
</p>

## How it works

| Part                | Built with                                                        |
| ------------------- | ----------------------------------------------------------------- |
| Web app             | Next.js 16 and React 19, with SCSS modules and its own components |
| Worker              | A Node process that takes one task at a time from a queue         |
| Data                | SQLite through Node's built-in driver, with hand-written SQL      |
| Reading and scoring | Claude, and TypeSafe's Jev for yes-or-no checks                   |
| Resume PDFs         | PDFKit                                                            |
| Sign-in             | A Tailscale login, then a passkey                                 |

The web app and the worker share one database and never call each other. The
web app queues a task, the worker does it, and open pages update by themselves.

Some choices that shaped the code:

- **Postings and emails are untrusted.** They reach a model as data, and code
  checks each answer before it is used.
- **Spending has a cap.** Every model call is logged with its cost, and work
  waits or is skipped once the budget is used up.
- **Tasks are safe to run twice,** so one that was cut off can start again.
- **Few dependencies.** There is no ORM, no component library and no queue
  service.

More detail:

- [Routes](applications/web/app/README.md), [worker tasks](applications/worker/README.md)
  and [database tables](packages/database/README.md), which a lint rule keeps
  current
- [Code conventions](documentation/code-conventions.md)

Some database migrations name a "record". Those are design notes kept outside
this repository.

## Run it

You need Node 26 and pnpm 12. You don't need any accounts or API keys: the
sample settings use stand-ins for every outside service.

```sh
pnpm install
cp .env.example .env
```

In `.env`, set `TOKEN_ENC_KEY` to the output of `openssl rand -base64 32`, and
remove the `#` in front of `DEV_ASSUME_OWNER_LOGIN=true`. Then start the app on
a database of invented jobs:

```sh
PORTLESS=0 pnpm dev:seeded
```

Open <http://localhost:3000> and create a passkey when it asks.

## How it's tested

```sh
pnpm typecheck
pnpm lint
pnpm test        # rules and data functions, against a real in-memory database
pnpm test:e2e    # whole journeys in a browser, against the production build
```

GitHub Actions runs these on every pull request, with the most important
browser tests, and builds the container image. No test calls an outside
service, so they check how the app handles a model's answers, not how good those
answers are.
