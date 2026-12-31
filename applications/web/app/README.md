# Routes

Every address the web app answers, and the code behind it. Next.js maps each folder here to an address: a `page.tsx` is a screen and a `route.ts` is an endpoint. The files here stay thin; the work is in `products/`.

Update this page in the pull request that adds, moves or removes a route. `pnpm lint` fails when a route file is missing from it or a link here points to a file that is gone.

## How a request travels

```mermaid
flowchart LR
  browser(["Browser"]) --> proxy{"proxy.ts<br/>owner's Tailscale login?"}
  proxy -- no --> blocked["403 blocked page<br/>blocked-page.ts"]
  proxy -- yes --> entry
  proxy -- yes --> signedIn
  proxy -- yes --> handlers

  subgraph signedIn ["Signed-in screens: (signed-in)/"]
    home["/<br/>Jobs"]
    job["/jobs/[postingId]<br/>One job"]
    replace["/jobs/[postingId]/replace<br/>Replace a posting"]
    profile["/profile"]
    material["/profile/resume-material"]
    growth["/profile/growth"]
    improve["/profile/improve-your-resume"]
    analytics["/analytics"]
    appQuality["/analytics/app-quality"]
    settings["/settings"]
    bankPull["/settings/bank-pull"]
    technologyPairs["/settings/technology-pairs"]
    termSwaps["/settings/term-swaps"]
  end

  subgraph entry ["Sign-in screens"]
    setup["/setup<br/>First passkey"]
    signin["/signin"]
    addDevice["/add-device"]
  end

  subgraph handlers ["Endpoints: route.ts"]
    passkeys["POST /enrollment/*<br/>POST /signin/*<br/>POST /add-device/*"]
    oauth["GET /oauth/google/callback"]
    resumePdf["GET /jobs/[postingId]/resume-pdf"]
    liveUpdates["GET /live-updates"]
  end

  signedIn -. "no session, no passkey yet" .-> setup
  signedIn -. "no session" .-> signin
  setup -. "a passkey exists" .-> signin
  entry -. "passkey accepted" .-> home
  entry -- "passkey prompt" --> passkeys
  settings -- "Connect Gmail" --> oauth
  signedIn -- "Download PDF" --> resumePdf
  signedIn -- "jobs changed?" --> liveUpdates
  oauth -. "back" .-> settings
```

Two checks guard every request (record 0003):

1. [`proxy.ts`](../proxy.ts) lets through only the owner's Tailscale login. Anyone else gets the blocked page. It also extends the session cookie on each page visit.
2. Each signed-in screen calls `requireSignedInSession()` from [`request/signed-in-session.ts`](../request/signed-in-session.ts). With no session it sends the browser to `/setup` while no passkey exists, and to `/signin` after.

## Screens

| Address                        | File                                                                                                     | What it renders                                                                                                                                                                                                    | Address parameters                                                                                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                            | [`(signed-in)/page.tsx`](<(signed-in)/page.tsx>)                                                         | Jobs: [`products/jobs/jobs-screen`](../products/jobs/jobs-screen)                                                                                                                                                  | `view`, `page`, `sort`                                                                                                                                                    |
| `/jobs/[postingId]`            | [`(signed-in)/jobs/[postingId]/page.tsx`](<(signed-in)/jobs/[postingId]/page.tsx>)                       | One job: [`products/jobs/job-page`](../products/jobs/job-page)                                                                                                                                                     | `tab`, and the list it came from: `view`, `page`, `sort`                                                                                                                  |
| `/jobs/[postingId]/replace`    | [`(signed-in)/jobs/[postingId]/replace/page.tsx`](<(signed-in)/jobs/[postingId]/replace/page.tsx>)       | Replace the posting of a job that is not saved: [`products/jobs/replace-posting`](../products/jobs/replace-posting)                                                                                                | The list it came from: `view`, `page`, `sort`                                                                                                                             |
| `/profile`                     | [`(signed-in)/profile/page.tsx`](<(signed-in)/profile/page.tsx>)                                         | [`products/profile/profile-form`](../products/profile/profile-form)                                                                                                                                                | None                                                                                                                                                                      |
| `/profile/resume-material`     | [`(signed-in)/profile/resume-material/page.tsx`](<(signed-in)/profile/resume-material/page.tsx>)         | The newest resume bank copy: [`products/resume-material/material-list`](../products/resume-material/material-list)                                                                                                 | `part`                                                                                                                                                                    |
| `/profile/growth`              | [`(signed-in)/profile/growth/page.tsx`](<(signed-in)/profile/growth/page.tsx>)                           | Improve your skills: a tile for each skill the saved jobs ask for and the resumes do not prove: [`products/jobs/growth`](../products/jobs/growth)                                                                  | None                                                                                                                                                                      |
| `/profile/improve-your-resume` | [`(signed-in)/profile/improve-your-resume/page.tsx`](<(signed-in)/profile/improve-your-resume/page.tsx>) | A tile for each skill the saved jobs ask for: [`products/jobs/improve-resume`](../products/jobs/improve-resume)                                                                                                    | None                                                                                                                                                                      |
| `/analytics`                   | [`(signed-in)/analytics/page.tsx`](<(signed-in)/analytics/page.tsx>)                                     | This week, the weekly graph and what came of the applications: [`products/analytics`](../products/analytics)                                                                                                       | `range`: `two-weeks` (the default), `month`, `three-months`, `six-months` or `year`                                                                                       |
| `/analytics/app-quality`       | [`(signed-in)/analytics/app-quality/page.tsx`](<(signed-in)/analytics/app-quality/page.tsx>)             | Skill names to add, what resume reviews keep saying and the owner's notes with what of them was archived, or how well postings are read: [`products/analytics/quality-parts`](../products/analytics/quality-parts) | `part`: `skill-names` (the default), `resume-reviews` or `reading`; `skill`, the name whose details are open; `archived=on`, with `resume-reviews`, for the Archived page |
| `/settings`                    | [`(signed-in)/settings/page.tsx`](<(signed-in)/settings/page.tsx>)                                       | Mail, model spending, posting reader, weekly goal, passkeys, add a device, sign out                                                                                                                                | `gmail=failed` after a failed Gmail connection                                                                                                                            |
| `/settings/bank-pull`          | [`(signed-in)/settings/bank-pull/page.tsx`](<(signed-in)/settings/bank-pull/page.tsx>)                   | The resume bank's address and pull: [`products/resume-material/bank-pull`](../products/resume-material/bank-pull)                                                                                                  | None                                                                                                                                                                      |
| `/settings/technology-pairs`   | [`(signed-in)/settings/technology-pairs/page.tsx`](<(signed-in)/settings/technology-pairs/page.tsx>)     | What counts for a technology: [`products/resume-material/technology-rules`](../products/resume-material/technology-rules)                                                                                          | None                                                                                                                                                                      |
| `/settings/term-swaps`         | [`(signed-in)/settings/term-swaps/page.tsx`](<(signed-in)/settings/term-swaps/page.tsx>)                 | Which spellings are the same: [`products/resume-material/technology-rules`](../products/resume-material/technology-rules)                                                                                          | None                                                                                                                                                                      |
| `/setup`                       | [`setup/page.tsx`](setup/page.tsx)                                                                       | [`products/sign-in/entry-screens`](../products/sign-in/entry-screens)                                                                                                                                              | None                                                                                                                                                                      |
| `/signin`                      | [`signin/page.tsx`](signin/page.tsx)                                                                     | [`products/sign-in/entry-screens`](../products/sign-in/entry-screens)                                                                                                                                              | `signed-out` after signing out                                                                                                                                            |
| `/add-device`                  | [`add-device/page.tsx`](add-device/page.tsx)                                                             | [`products/sign-in/entry-screens`](../products/sign-in/entry-screens)                                                                                                                                              | `code`, from the link made on Settings                                                                                                                                    |

The thirteen signed-in screens share the frame in [`layout/signed-in-frame.tsx`](../layout/signed-in-frame.tsx): the sidebar on a laptop, the header menu on a phone. A job that does not exist, or is dismissed, shows [`(signed-in)/jobs/[postingId]/not-found.tsx`](<(signed-in)/jobs/[postingId]/not-found.tsx>), as the replace page does for a saved or filtered job too.

Analytics has two pages, Overview at `/analytics` and App quality at `/analytics/app-quality`, Profile has four, About you at `/profile`, Resume material at `/profile/resume-material`, Improve your skills at `/profile/growth` and Improve your resume at `/profile/improve-your-resume`, and Settings has four, General at `/settings`, Bank pull at `/settings/bank-pull`, Technology pairs at `/settings/technology-pairs` and Term swaps at `/settings/term-swaps`. All ten are listed by [`layout/section-pages`](../layout/section-pages), under their section in the sidebar and in the phone's header menu, only while one of them is open. On a phone the header's button reads App quality, Resume material, Improve your skills, Improve your resume, Bank pull, Technology pairs or Term swaps on those pages. General is built from one section per product:

| Section        | Code                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| Mail           | [`products/gmail-connection/gmail-settings`](../products/gmail-connection/gmail-settings) |
| Model spend    | [`products/model-spending/spend-settings`](../products/model-spending/spend-settings)     |
| Posting reader | [`products/analytics/reader-settings`](../products/analytics/reader-settings)             |
| Weekly goal    | [`products/analytics/goal-settings`](../products/analytics/goal-settings)                 |
| Passkeys       | [`products/sign-in/passkeys-settings`](../products/sign-in/passkeys-settings)             |
| Add a device   | [`products/sign-in/add-device-settings`](../products/sign-in/add-device-settings)         |
| Session        | [`products/sign-in/session-settings`](../products/sign-in/session-settings)               |

### Address parameters

| Parameter | Values                                                                                                               | Read by                                                                                                                   |
| --------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `view`    | `new` (Search, the default), `unverified`, `low`, `saved`, `reviewing`, `applied`, `interviewing`, `offer`, `closed` | [`products/jobs/views/jobs-views.ts`](../products/jobs/views/jobs-views.ts)                                               |
| `sort`    | `date` (the default) or `score`                                                                                      | [`products/jobs/views/jobs-sort.ts`](../products/jobs/views/jobs-sort.ts)                                                 |
| `page`    | A page number, from 1                                                                                                | [`products/jobs/views/page-number.ts`](../products/jobs/views/page-number.ts)                                             |
| `tab`     | `overview` (the default), `description`, `application`                                                               | [`products/jobs/job-page/job-tabs.tsx`](../products/jobs/job-page/job-tabs.tsx)                                           |
| `part`    | `all` (the default), `job-<id>`, `projects`, `summaries`, `skills`, `education`, `location`                          | [`products/resume-material/material-list/material-parts.ts`](../products/resume-material/material-list/material-parts.ts) |

## Endpoints

Each `route.ts` only hands the request to a product.

| Method and address                 | File                                                                                                     | Handled by                                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /jobs/[postingId]/resume-pdf` | [`(signed-in)/jobs/[postingId]/resume-pdf/route.ts`](<(signed-in)/jobs/[postingId]/resume-pdf/route.ts>) | [`resume-pdf-download.ts`](../products/jobs/resume-tab/resume-pdf-download.ts): the PDF of the job's resume, as a download                                                          |
| `GET /live-updates`                | [`(signed-in)/live-updates/route.ts`](<(signed-in)/live-updates/route.ts>)                               | [`change-stream.ts`](../products/jobs/live-updates/change-stream.ts): a stream that says when an open page of jobs has to change; `seen` is the change mark the page was drawn with |
| `POST /enrollment/options`         | [`enrollment/options/route.ts`](enrollment/options/route.ts)                                             | [`passkey-registration.ts`](../products/sign-in/passkey-prompt/passkey-registration.ts): first passkey, step 1                                                                      |
| `POST /enrollment/verification`    | [`enrollment/verification/route.ts`](enrollment/verification/route.ts)                                   | [`passkey-registration.ts`](../products/sign-in/passkey-prompt/passkey-registration.ts): first passkey, step 2                                                                      |
| `POST /signin/options`             | [`signin/options/route.ts`](signin/options/route.ts)                                                     | [`passkey-sign-in.ts`](../products/sign-in/passkey-prompt/passkey-sign-in.ts): sign in, step 1                                                                                      |
| `POST /signin/verification`        | [`signin/verification/route.ts`](signin/verification/route.ts)                                           | [`passkey-sign-in.ts`](../products/sign-in/passkey-prompt/passkey-sign-in.ts): sign in, step 2                                                                                      |
| `POST /add-device/options`         | [`add-device/options/route.ts`](add-device/options/route.ts)                                             | [`passkey-registration.ts`](../products/sign-in/passkey-prompt/passkey-registration.ts): another device, step 1                                                                     |
| `POST /add-device/verification`    | [`add-device/verification/route.ts`](add-device/verification/route.ts)                                   | [`passkey-registration.ts`](../products/sign-in/passkey-prompt/passkey-registration.ts): another device, step 2                                                                     |
| `GET /oauth/google/callback`       | [`oauth/google/callback/route.ts`](oauth/google/callback/route.ts)                                       | [`gmail-callback.ts`](../products/gmail-connection/connect/gmail-callback.ts): back to `/settings`                                                                                  |

Buttons and forms on the screens call server actions, not these endpoints. Those sit beside the component that uses them, in files named `*-action.ts` or `*-actions.ts` under `products/`.

## Files Next.js serves itself

| Address                 | File                                                  |
| ----------------------- | ----------------------------------------------------- |
| `/manifest.webmanifest` | [`manifest.ts`](manifest.ts), colors from record 0023 |
| `/icon.png`             | [`icon.png`](icon.png)                                |
| `/apple-icon.png`       | [`apple-icon.png`](apple-icon.png)                    |

[`layout.tsx`](layout.tsx) wraps every page with the font, the tokens and the base styles.
