#!/usr/bin/env bash
set -euo pipefail

for name in RENDER_API_KEY RENDER_SERVICE_ID CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID GITHUB_SHA GITHUB_REPOSITORY GITHUB_TOKEN; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing deployment setting: $name" >&2
    exit 1
  fi
done

# Never release an older queued build after a newer commit reaches main.
latest_commit() {
  curl --fail-with-body --silent --show-error --retry 3 \
    -H "Authorization: Bearer ${GITHUB_TOKEN}" -H 'Accept: application/vnd.github+json' \
    "https://api.github.com/repos/${GITHUB_REPOSITORY}/commits/main" | jq -r '.sha'
}
latest=$(latest_commit)
if [[ "$latest" != "$GITHUB_SHA" ]]; then
  echo "Skipping superseded commit $GITHUB_SHA"
  exit 0
fi

api="https://api.render.com/v1/services/${RENDER_SERVICE_ID}/deploys"
response=$(curl --fail-with-body --silent --show-error --retry 3 \
  -H "Authorization: Bearer ${RENDER_API_KEY}" -H 'Content-Type: application/json' \
  -d "{\"commitId\":\"${GITHUB_SHA}\"}" "$api")
deploy_id=$(jq -r '.id // empty' <<< "$response")
if [[ -z "$deploy_id" ]]; then
  echo 'Render did not return a deploy ID' >&2
  exit 1
fi
echo "Waiting for Render deploy $deploy_id"
for attempt in {1..100}; do
  response=$(curl --fail-with-body --silent --show-error --retry 3 \
    -H "Authorization: Bearer ${RENDER_API_KEY}" "$api/$deploy_id")
  status=$(jq -r '.status // empty' <<< "$response")
  commit=$(jq -r '.commit.id // empty' <<< "$response")
  if [[ "$status" == live ]]; then
    if [[ "$commit" != "$GITHUB_SHA" ]]; then
      echo "Render deployed unexpected commit: $commit" >&2
      exit 1
    fi
    break
  fi
  if [[ "$status" == build_failed || "$status" == update_failed || "$status" == pre_deploy_failed || "$status" == canceled || "$status" == deactivated ]]; then
    echo "Render deploy ended with $status; frontend remains on its previous version" >&2
    exit 1
  fi
  if (( attempt == 100 )); then
    echo 'Timed out waiting for Render; frontend remains on its previous version' >&2
    exit 1
  fi
  sleep 15
done

latest=$(latest_commit)
if [[ "$latest" != "$GITHUB_SHA" ]]; then
  echo "A newer commit is pending; skipping frontend release for $GITHUB_SHA"
  exit 0
fi
curl --fail --silent --show-error --retry 3 https://transformer-fsp-api.onrender.com/health/ready > /dev/null
npx --yes wrangler@4 pages deploy frontend-dist --project-name trafo-frp \
  --branch main --commit-hash "$GITHUB_SHA"
