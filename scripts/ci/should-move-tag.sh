#!/usr/bin/env bash
# The `release` job of publish-image.yml: prints whether this run may move
# `latest`. It takes the commit `latest` was built from, which may be empty,
# and this run's commit. It needs the whole history of main.

set -euo pipefail

held="$1"
current="$2"

# Git's status for a revision it does not know is a failure too, so it moves.
if [ "$held" != "$current" ] &&
  git merge-base --is-ancestor "$current" "$held" 2> /dev/null; then
  echo false
else
  echo true
fi
