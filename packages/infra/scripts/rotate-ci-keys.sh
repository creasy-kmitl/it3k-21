#!/usr/bin/env bash
# Gives one deploy target its own keys, as secrets of a GitHub environment that
# only that target's branch may use. Run it again to rotate them.
#
#   rotate-ci-keys.sh prod      Cloudflare token and session key, branch prod
#   rotate-ci-keys.sh staging   the same for staging, branch main
#   rotate-ci-keys.sh preview   the same for pull requests, any branch
#   rotate-ci-keys.sh relay     the sign-in relay key staging and previews share
#
# Needs `cf` and `gh`, signed in with rights over tokens and repository
# secrets. Values go straight from one to the other and are never printed.
# Afterwards, deploy the stage, then delete its previous token in Cloudflare.
set -euo pipefail

REPO="creasy-kmitl/it3k-21"
TARGET="${1:?prod, staging, preview or relay}"

secret() { gh secret set "$1" --repo "$REPO" --env "$2"; }

if [[ "$TARGET" == relay ]]; then
  key=$(openssl rand -hex 32)
  for name in staging preview; do printf %s "$key" | secret OAUTH_PROXY_SECRET "$name"; done
  exit 0
fi

case "$TARGET" in
  prod) branch=prod ;;
  staging) branch=main ;;
  preview) branch="" ;;
  *) echo "unknown target: $TARGET" >&2; exit 1 ;;
esac

# The account the target deploys to; previews may use one of their own.
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:?set the target account id}"

if [[ -n "${DRY_RUN:-}" ]]; then :; elif [[ -n "$branch" ]]; then
  gh api --silent -X PUT "repos/$REPO/environments/$TARGET" --input - \
    <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
  policies="repos/$REPO/environments/$TARGET/deployment-branch-policies"
  if ! gh api "$policies" --jq '.branch_policies[].name' | grep -qx "$branch"; then
    gh api --silent -X POST "$policies" -f name="$branch"
  fi
else
  gh api --silent -X PUT "repos/$REPO/environments/$TARGET"
fi

policies=$(
  cf accounts tokens permission-groups list 2>/dev/null | python3 -c '
import json, os, sys

ACCOUNT = ["Workers Scripts Write", "Workers KV Storage Write", "Workers R2 Storage Write",
           "Workers Tail Read", "D1 Write", "Queues Write", "Secrets Store Write",
           "Account Settings Write"]
ZONE = ["Zone Read", "DNS Write", "Workers Routes Write", "SSL and Certificates Write",
        "Dynamic URL Redirects Write"]
text = sys.stdin.read()
ids = {g["name"]: g["id"] for g in json.loads(text[text.index("["):])}
account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
zones = os.environ.get("ZONE_IDS", "").split()
rules = [(ACCOUNT, {f"com.cloudflare.api.account.{account}": "*"})]
if zones:
    rules.append((ZONE, {f"com.cloudflare.api.account.zone.{zone}": "*" for zone in zones}))
print(json.dumps([{"effect": "allow", "resources": on,
                   "permission_groups": [{"id": ids[name]} for name in names]}
                  for names, on in rules]))'
)
name="it3k-ci-$TARGET-$(date +%Y%m%d%H%M)"

if [[ -n "${DRY_RUN:-}" ]]; then
  cf accounts tokens create --name "$name" --policies "$policies" --dry-run
  exit 0
fi

cf accounts tokens create --name "$name" --policies "$policies" 2>/dev/null | python3 -c '
import json, sys
text = sys.stdin.read()
token = json.loads(text[text.index("{"):])
sys.stdout.write((token.get("result") or token)["value"])' | secret CLOUDFLARE_API_TOKEN "$TARGET"
printf %s "$CLOUDFLARE_ACCOUNT_ID" | secret CLOUDFLARE_ACCOUNT_ID "$TARGET"
openssl rand -hex 32 | tr -d '\n' | secret BETTER_AUTH_SECRET "$TARGET"
echo "$TARGET now uses the token $name"
