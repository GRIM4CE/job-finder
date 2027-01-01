# The Job Finder web app and worker, built for linux/amd64 only. Build it
# with `docker build --platform linux/amd64 .`; the publish workflow and CI both
# pass that flag. The image holds no secrets and no
# deployment values: they come from the environment at run time.

FROM node:26-slim AS build
WORKDIR /repository

# Keeps the project layout for every pnpm command, as CI does: without it, the
# check pnpm runs before each script reinstalls with the global store.
ENV pnpm_config_virtual_store_type=project

# node:26-slim has no pnpm. Install the version package.json pins, without
# running any install script.
COPY package.json ./
RUN npm install --global --ignore-scripts \
    "pnpm@$(node --print "require('./package.json').packageManager.replace(/^pnpm@/, '').split('+')[0]")"

COPY . .
RUN CI=true pnpm install --frozen-lockfile --config.virtualStoreType=project
RUN pnpm build

# The standalone server does not carry its static files, so they are copied
# beside it, as playwright.config.ts does for `pnpm test:e2e`. The migration
# SQL files go where the migration runner looks for them, at the same place in
# the tree as in the repository. The worker is TypeScript that Node runs
# directly, so its files and the packages it needs at run time (those the
# worker lists under dependencies, and the ones they list) are copied as
# source, without their tests or test fixtures. The links pnpm makes between
# workspace packages are made here with `ln -s`: .dockerignore keeps every
# node_modules folder out of the build. Each link must point at the package's
# real path, outside any node_modules folder, or Node refuses to strip its
# types. Next.js traces the optional image library sharp, a native module the
# app never uses; it is removed, and the build fails if any native module is
# left. Every file is made readable by any uid, so the image runs as whatever
# user the server names.
# The worker also imports postal-mime, parse5 and the Anthropic SDK at run
# time, with no bundler, through packages/gmail-client,
# packages/job-posting-client and packages/anthropic-client. They are copied as real
# folders, links followed, beside each package: parse5 needs entities in the
# same folder, and entities sits next to parse5's real folder in the install,
# not linked from the package. The SDK needs @opentelemetry/api and
# standardwebhooks beside it, and standardwebhooks needs @stablelib/base64 and
# fast-sha256 beside it; all of them sit next to the SDK's or
# standardwebhooks's real folder in the install. (json-schema-to-ts, the SDK's
# third dependency, holds types only.) No version number is written here. The
# listing package's fixtures are not copied: only the fake client reads them,
# and the image never runs it.
# packages/resume-pdf makes a resume's PDF with pdfkit and reads one with unpdf.
# pdfkit, unpdf and each package pdfkit and its fontkit need are copied as real
# folders into the one folder beside it, and the six font files of
# packages/design-system, which it reads by path, to the same place in the tree.
WORKDIR /repository/applications/web/.next/standalone
RUN cp -R ../static applications/web/.next/static \
    && mkdir -p packages/database/migrations \
    && cp /repository/packages/database/migrations/*.sql packages/database/migrations/ \
    && mkdir -p applications/worker/node_modules/@job-finder \
    && cp /repository/applications/worker/package.json /repository/applications/worker/*.ts applications/worker/ \
    && for package in company-board-client database gmail-client hacker-news-client himalayas-client http-client job-posting-client anthropic-client portfolio-client posting-filter posting-reading posting-scoring posting-sorting resume-building resume-pdf sign-in typesafe-client utilities; do \
         mkdir -p "packages/$package/node_modules/@job-finder" \
         && cp "/repository/packages/$package/package.json" "packages/$package/" \
         && cp -R "/repository/packages/$package/src" "packages/$package/" \
         && find "packages/$package/src" -type d -name tests -prune -exec rm -rf {} + ; \
       done \
    && ln -s ../../../../packages/company-board-client applications/worker/node_modules/@job-finder/company-board-client \
    && ln -s ../../../../packages/database applications/worker/node_modules/@job-finder/database \
    && ln -s ../../../../packages/gmail-client applications/worker/node_modules/@job-finder/gmail-client \
    && ln -s ../../../../packages/hacker-news-client applications/worker/node_modules/@job-finder/hacker-news-client \
    && ln -s ../../../../packages/himalayas-client applications/worker/node_modules/@job-finder/himalayas-client \
    && ln -s ../../../../packages/job-posting-client applications/worker/node_modules/@job-finder/job-posting-client \
    && ln -s ../../../../packages/portfolio-client applications/worker/node_modules/@job-finder/portfolio-client \
    && ln -s ../../../../packages/anthropic-client applications/worker/node_modules/@job-finder/anthropic-client \
    && ln -s ../../../../packages/posting-filter applications/worker/node_modules/@job-finder/posting-filter \
    && ln -s ../../../../packages/posting-reading applications/worker/node_modules/@job-finder/posting-reading \
    && ln -s ../../../../packages/posting-scoring applications/worker/node_modules/@job-finder/posting-scoring \
    && ln -s ../../../../packages/posting-sorting applications/worker/node_modules/@job-finder/posting-sorting \
    && ln -s ../../../../packages/resume-building applications/worker/node_modules/@job-finder/resume-building \
    && ln -s ../../../../packages/resume-pdf applications/worker/node_modules/@job-finder/resume-pdf \
    && ln -s ../../../../packages/typesafe-client applications/worker/node_modules/@job-finder/typesafe-client \
    && ln -s ../../../../packages/utilities applications/worker/node_modules/@job-finder/utilities \
    && ln -s ../../../utilities packages/database/node_modules/@job-finder/utilities \
    && cp -RL /repository/packages/gmail-client/node_modules/postal-mime packages/gmail-client/node_modules/postal-mime \
    && cp -RL /repository/packages/gmail-client/node_modules/parse5 packages/gmail-client/node_modules/parse5 \
    && cp -RL "$(realpath /repository/packages/gmail-client/node_modules/parse5)/../entities" packages/gmail-client/node_modules/entities \
    && ln -s ../../../database packages/job-posting-client/node_modules/@job-finder/database \
    && cp -RL /repository/packages/job-posting-client/node_modules/parse5 packages/job-posting-client/node_modules/parse5 \
    && cp -RL "$(realpath /repository/packages/job-posting-client/node_modules/parse5)/../entities" packages/job-posting-client/node_modules/entities \
    && ln -s ../../../anthropic-client packages/job-posting-client/node_modules/@job-finder/anthropic-client \
    && ln -s ../../../utilities packages/job-posting-client/node_modules/@job-finder/utilities \
    && ln -s ../../../http-client packages/job-posting-client/node_modules/@job-finder/http-client \
    && ln -s ../../../database packages/anthropic-client/node_modules/@job-finder/database \
    && ln -s ../../../utilities packages/anthropic-client/node_modules/@job-finder/utilities \
    && mkdir -p packages/anthropic-client/node_modules/@anthropic-ai \
    && cp -RL /repository/packages/anthropic-client/node_modules/@anthropic-ai/sdk packages/anthropic-client/node_modules/@anthropic-ai/sdk \
    && cp -RL "$(realpath /repository/packages/anthropic-client/node_modules/@anthropic-ai/sdk)/../../@opentelemetry" packages/anthropic-client/node_modules/@opentelemetry \
    && cp -RL "$(realpath /repository/packages/anthropic-client/node_modules/@anthropic-ai/sdk)/../../standardwebhooks" packages/anthropic-client/node_modules/standardwebhooks \
    && cp -RL "$(realpath "$(realpath /repository/packages/anthropic-client/node_modules/@anthropic-ai/sdk)/../../standardwebhooks")/../@stablelib" packages/anthropic-client/node_modules/@stablelib \
    && cp -RL "$(realpath "$(realpath /repository/packages/anthropic-client/node_modules/@anthropic-ai/sdk)/../../standardwebhooks")/../fast-sha256" packages/anthropic-client/node_modules/fast-sha256 \
    && ln -s ../../../database packages/posting-filter/node_modules/@job-finder/database \
    && ln -s ../../../job-posting-client packages/posting-filter/node_modules/@job-finder/job-posting-client \
    && ln -s ../../../database packages/posting-scoring/node_modules/@job-finder/database \
    && ln -s ../../../job-posting-client packages/posting-scoring/node_modules/@job-finder/job-posting-client \
    && ln -s ../../../anthropic-client packages/posting-scoring/node_modules/@job-finder/anthropic-client \
    && ln -s ../../../utilities packages/posting-scoring/node_modules/@job-finder/utilities \
    && ln -s ../../../portfolio-client packages/posting-scoring/node_modules/@job-finder/portfolio-client \
    && ln -s ../../../database packages/posting-reading/node_modules/@job-finder/database \
    && ln -s ../../../anthropic-client packages/posting-reading/node_modules/@job-finder/anthropic-client \
    && ln -s ../../../utilities packages/posting-reading/node_modules/@job-finder/utilities \
    && ln -s ../../../portfolio-client packages/posting-reading/node_modules/@job-finder/portfolio-client \
    && ln -s ../../../typesafe-client packages/posting-reading/node_modules/@job-finder/typesafe-client \
    && ln -s ../../../anthropic-client packages/resume-building/node_modules/@job-finder/anthropic-client \
    && ln -s ../../../database packages/resume-building/node_modules/@job-finder/database \
    && ln -s ../../../portfolio-client packages/resume-building/node_modules/@job-finder/portfolio-client \
    && ln -s ../../../posting-reading packages/resume-building/node_modules/@job-finder/posting-reading \
    && ln -s ../../../utilities packages/resume-building/node_modules/@job-finder/utilities \
    && ln -s ../../../resume-building packages/resume-pdf/node_modules/@job-finder/resume-building \
    && cp -RL /repository/packages/resume-pdf/node_modules/pdfkit packages/resume-pdf/node_modules/pdfkit \
    && cp -RL /repository/packages/resume-pdf/node_modules/unpdf packages/resume-pdf/node_modules/unpdf \
    && for package in @noble fflate fontkit linebreak png-js; do \
         cp -RL "$(realpath /repository/packages/resume-pdf/node_modules/pdfkit)/../$package" "packages/resume-pdf/node_modules/$package" ; \
       done \
    && for package in brotli dfa restructure unicode-properties unicode-trie; do \
         cp -RL "$(realpath "$(realpath /repository/packages/resume-pdf/node_modules/pdfkit)/../fontkit")/../$package" "packages/resume-pdf/node_modules/$package" ; \
       done \
    && mkdir -p packages/design-system/fonts \
    && cp /repository/packages/design-system/fonts/*.ttf packages/design-system/fonts/ \
    && ln -s ../../../database packages/portfolio-client/node_modules/@job-finder/database \
    && ln -s ../../../http-client packages/portfolio-client/node_modules/@job-finder/http-client \
    && ln -s ../../../utilities packages/portfolio-client/node_modules/@job-finder/utilities \
    && ln -s ../../../typesafe-client packages/posting-filter/node_modules/@job-finder/typesafe-client \
    && ln -s ../../../portfolio-client packages/posting-filter/node_modules/@job-finder/portfolio-client \
    && ln -s ../../../utilities packages/posting-filter/node_modules/@job-finder/utilities \
    && ln -s ../../../database packages/typesafe-client/node_modules/@job-finder/database \
    && ln -s ../../../utilities packages/typesafe-client/node_modules/@job-finder/utilities \
    && ln -s ../../../http-client packages/typesafe-client/node_modules/@job-finder/http-client \
    && ln -s ../../../database packages/gmail-client/node_modules/@job-finder/database \
    && ln -s ../../../sign-in packages/gmail-client/node_modules/@job-finder/sign-in \
    && ln -s ../../../utilities packages/gmail-client/node_modules/@job-finder/utilities \
    && ln -s ../../../http-client packages/gmail-client/node_modules/@job-finder/http-client \
    && ln -s ../../../http-client packages/hacker-news-client/node_modules/@job-finder/http-client \
    && ln -s ../../../job-posting-client packages/hacker-news-client/node_modules/@job-finder/job-posting-client \
    && ln -s ../../../utilities packages/hacker-news-client/node_modules/@job-finder/utilities \
    && ln -s ../../../database packages/himalayas-client/node_modules/@job-finder/database \
    && ln -s ../../../http-client packages/himalayas-client/node_modules/@job-finder/http-client \
    && ln -s ../../../job-posting-client packages/himalayas-client/node_modules/@job-finder/job-posting-client \
    && ln -s ../../../utilities packages/himalayas-client/node_modules/@job-finder/utilities \
    && ln -s ../../../database packages/company-board-client/node_modules/@job-finder/database \
    && ln -s ../../../http-client packages/company-board-client/node_modules/@job-finder/http-client \
    && ln -s ../../../job-posting-client packages/company-board-client/node_modules/@job-finder/job-posting-client \
    && ln -s ../../../posting-sorting packages/company-board-client/node_modules/@job-finder/posting-sorting \
    && ln -s ../../../utilities packages/company-board-client/node_modules/@job-finder/utilities \
    && ln -s ../../../anthropic-client packages/posting-sorting/node_modules/@job-finder/anthropic-client \
    && ln -s ../../../database packages/posting-sorting/node_modules/@job-finder/database \
    && ln -s ../../../portfolio-client packages/posting-sorting/node_modules/@job-finder/portfolio-client \
    && ln -s ../../../posting-scoring packages/posting-sorting/node_modules/@job-finder/posting-scoring \
    && ln -s ../../../utilities packages/posting-sorting/node_modules/@job-finder/utilities \
    && ln -s ../../../database packages/sign-in/node_modules/@job-finder/database \
    && ln -s ../../../utilities packages/sign-in/node_modules/@job-finder/utilities \
    && rm -rf node_modules/.pnpm/sharp@* node_modules/.pnpm/@img+* \
    && find . -name "*.node" -o -name "*.so" -o -name "*.so.*" > /tmp/native-files \
    && if [ -s /tmp/native-files ]; then cat /tmp/native-files; exit 1; fi \
    && chmod -R a+rX .

FROM node:26-slim
ENV NODE_ENV=production \
    HOSTNAME=127.0.0.1 \
    PORT=3000

# The standalone output with its static files and the migration SQL files,
# and the worker with the packages it runs. The web server is the default
# command; the worker's container names its own.
COPY --from=build /repository/applications/web/.next/standalone /app

# The standalone server changes to its own folder when it starts.
WORKDIR /app/applications/web
USER node
EXPOSE 3000
CMD ["node", "server.js"]
