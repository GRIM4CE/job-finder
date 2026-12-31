# Job Finder

A personal app that reads job-alert email, filters and scores postings against its owner's profile, builds a resume for each saved job, and tracks applications. It has one user: its owner.

This is a snapshot of a private repository, published for reading. All of the names, companies and jobs in it are invented. Comments that name a "record" refer to design notes that are not included.

## What is here

- `applications/web`: the Next.js app, with one folder per product under `products/`
- `applications/worker`: the Node worker that reads mail, scores postings and builds resumes
- `packages/`: the shared code, such as the database, the design system and the clients
- `linting/`: the project's own lint rules

## Run it

You need Node 26 and pnpm.

```sh
pnpm install
cp .env.example .env
```

Put your own value in `TOKEN_ENC_KEY`, made with `openssl rand -base64 32`. The clients in `.env.example` are fakes, so no other key is needed to look around. Then:

```sh
pnpm typecheck
pnpm lint
pnpm test
```
