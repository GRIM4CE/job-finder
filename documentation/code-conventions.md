# Code conventions

The rules for code that need judgment, because no check catches a break. `pnpm lint` states the rest, in `eslint.config.js` and `linting/`, and this page does not repeat them. When a rule here becomes a check, delete it here.

## Security and data

- Behind sign-in, a page, a route handler and a component that reads data call `requireSignedInSession()`. A server action starts with `requireSignedInAction()`, which also checks the Origin header; a `POST` route handler checks it itself. The Gmail callback is the one exception.
- Email and posting text is untrusted input to prompts.
- Task handlers are safe to run twice.
- Profile versions and status history are append-only. One migration corrected the imported history, once.
- The database is Node's built-in `node:sqlite`: no ORM, query builder or driver. Row types are written by hand beside the queries that return them: `<Table>Row` with the column names as SQL writes them, and `New<Table>` in camel case for an insert.
- What is stored as JSON, such as a copy of the resume bank or a built resume, is never rewritten. A field added to its shape is optional, so that older copies can still be read.
- Migrations are numbered SQL files written by hand. An applied one is never edited. An id is an integer primary key, and a time is text holding an ISO 8601 UTC timestamp with milliseconds.

## Where code goes

- Queries, normalization and anything the worker runs live in `packages/`, and every query in `packages/database`. A product holds only web-side work: screens, components, server actions and the rules only its screens use.
- Each environment variable is validated by the package that reads it, and the startup check calls that validator. A variable set to an empty string counts as missing.
- Packages do not depend on each other in a circle.
- Search for an existing helper before writing one. A helper that two or more packages or applications use goes in `packages/utilities`, one file per topic. Until then it stays beside the code that uses it.
- A product's top level holds only feature folders, each named for one thing the owner sees or does. Code that several features share gets a folder named for what it is.
- A server action has a file of its own, in the feature that calls it.
- A type lives beside the code that makes it.
- A function that turns a time into a day or a clock time takes the time zone as an argument. The web app passes `serverTimeZone()`, and tests pass `UTC`.

## Files and names

- A name says what the code does: someone who has not opened the folder can tell what is in it. Keep a name that exists; rename only where the issue says to.
- A file holds one area of the code, not one function. Code that changes together shares a file, and a new file is for a new area or a file nearing its limit.
- When a limit is hit, split the code. Never disable or loosen the check.
- Helper functions in test files escape the function-length check. Keep them short by hand.
- Write in American English: code names, interface text, documentation, tickets and commit messages.

## Only what is used

- Delete unused code when you find it: a component, helper or export that nothing imports.
- Add no option, setting or fallback branch for something not in use yet.

## Comments

- Comment only what a competent editor would get wrong without it. Never describe what the code does.

## Screens

- Styles are SCSS modules that read CSS token variables.
- Screens style only layout. A new look is a new variant of a component in `packages/design-system/components/`. The blocked page (`applications/web/blocked-page.ts`) is the one known exception: a raw HTML string with its own copy of the colors.
- A signed-in page draws its main area with `PageArea`. A page that needs another layout gets it from the design system, with its reason in `documentation/screens.md`.
- A component that takes a `className` sets its own layout defaults in `:where()`, so that the screen's class wins.

## Tests

- A rule is unit-tested with Vitest in the package or product that holds it. Playwright covers flows, guards and one screen check per width; what a screen says gets unit tests.
- A new journey's main flow and each new guard end their test title in `@smoke`, or in `${smokeAtLaptop(viewport)}` inside a loop over widths. CI runs only those; the whole suite runs locally before a pull request opens.
- Data functions are tested against a real in-memory database, never a fake.
- Tests never call an outside service, such as Gmail or Anthropic.
- A test never depends on the exact width of text, which differs between the Mac and Linux.
- A unit test sits in the `tests` folder of the folder whose code it tests.
- An end-to-end test file imports `test` from `tests/end-to-end/database-state.ts`, not from `@playwright/test`: that `test` empties the database and the fake mail folder before each test. Only the image test uses the plain one.
- A new table, column or saved-job status gets invented data in the seed, `applications/worker/seed/`.
