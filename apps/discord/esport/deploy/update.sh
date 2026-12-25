#!/usr/bin/env bash
# Pulls the bot's image and restarts the bot only if it changed, and only if
# GitHub vouches that .github/workflows/discord-bot.yml built it from main.
# Whoever can push to the registry can move :latest, but cannot sign for that.
# This VM has no public IP, so it fetches instead of being pushed to. Safe to
# run any time. To pin a version: `echo sha-<commit> > image-tag`.
set -euo pipefail
cd "$(dirname "$0")"

repo=creasy-kmitl/it3k-21
image=ghcr.io/creasy-kmitl/it3k-esport-bot
# What compose.yaml runs; only this script moves it.
verified=it3k-esport-bot:verified

if [[ ! -f .env ]]; then
  echo "no .env in $PWD yet; nothing to run"
  exit 0
fi

tag=latest
if [[ -f image-tag ]]; then tag=$(tr -d '[:space:]' < image-tag); fi

docker pull --quiet "$image:$tag" >/dev/null
new=$(docker image inspect --format '{{.Id}}' "$image:$tag")
old=$(docker image inspect --format '{{.Id}}' "$verified" 2>/dev/null || true)

if [[ "$new" != "$old" ]]; then
  # The digest, not the tag, which could move between the check and the run.
  digest=$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$new" |
    grep -m1 "^$image@sha256:")
  gh attestation verify "oci://$digest" \
    --repo "$repo" \
    --signer-workflow "$repo/.github/workflows/discord-bot.yml" \
    --source-ref refs/heads/main \
    --deny-self-hosted-runners >/dev/null
  docker tag "$new" "$verified"
  echo "bot image is now $digest (was ${old:-none})"
fi

docker compose up --detach --remove-orphans bot

if [[ "$new" != "$old" ]]; then
  # Old bot images only; nothing else on this machine.
  docker image prune --force --filter "label=org.opencontainers.image.title=it3k esport bot" >/dev/null
fi
