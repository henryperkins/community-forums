#!/usr/bin/env bash
set -euo pipefail

# Creates, once per Google Cloud project, everything configure.sh expects to
# exist already: the APIs, the private-IP database, the uploads bucket, the
# image registry, the service accounts with their roles, and the generated
# secrets. It converges: every step skips what is already there, so a rerun
# after a failure carries on where it stopped.
#
# It prints no secret. Generated values go from a pipe straight into Secret
# Manager, and the database passwords reach the Cloud SQL API on stdin, never
# on a command line.
#
# Order for a new project (runbook: docs/runbooks/deployment-cloud-run.md §1a):
#   1. deploy/cloudrun/bootstrap.sh            (this file)
#   2. build and push the first image          (configure.sh deploys it)
#   3. IMAGE=<image> deploy/cloudrun/configure.sh
#
# To carry an existing forum's data over, create retroboards-app-key from the
# old project's key before step 1 (this script never replaces a secret), then
# import the database export once the instance exists (runbook §1a).

PROJECT=gen-lang-client-0728802797
REGION=us-east4
SQL_NAME=retroboards-db
DATA_BUCKET="$PROJECT-retroboards-data"
REGISTRY=retroboards
PSA_RANGE=google-managed-services-default
RUNTIME_SA="retroboards-app@$PROJECT.iam.gserviceaccount.com"
DEPLOY_SA="retroboards-deploy@$PROJECT.iam.gserviceaccount.com"

g() { gcloud "$@" --project="$PROJECT" --quiet; }
# A lookup that fails for any reason reads as "absent"; the create that
# follows then fails loudly rather than skipping a resource that is missing.
exists() { gcloud "$@" --project="$PROJECT" >/dev/null 2>&1; }
# Git Bash on Windows: native programs (gcloud, curl) need Windows paths and
# write CRLF. Both helpers are no-ops elsewhere.
native() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
lines() { tr -d '\r'; }
# New service accounts take a few seconds to become usable in IAM bindings.
retry() {
    local attempt
    for attempt in 1 2 3 4 5; do
        "$@" && return 0
        sleep $((attempt * 5))
    done
    "$@"
}

echo "bootstrap: APIs"
# `gcloud run deploy --set-cloudsql-instances` checks sql-component as well as
# sqladmin, and aborts a --quiet deploy if it is off.
g services enable run.googleapis.com sqladmin.googleapis.com sql-component.googleapis.com \
    cloudscheduler.googleapis.com \
    artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com \
    servicenetworking.googleapis.com compute.googleapis.com iam.googleapis.com \
    iamcredentials.googleapis.com storage.googleapis.com logging.googleapis.com \
    monitoring.googleapis.com

# The database gets a private address on the default network and nothing
# public; the service and jobs reach it over Direct VPC egress (configure.sh).
echo "bootstrap: private services access on the default network"
if ! exists compute addresses describe "$PSA_RANGE" --global; then
    g compute addresses create "$PSA_RANGE" --global --purpose=VPC_PEERING \
        --prefix-length=20 --network=default
fi
if ! gcloud services vpc-peerings list --network=default --project="$PROJECT" \
    --format='value(reservedPeeringRanges)' 2>/dev/null | lines | grep -qw "$PSA_RANGE"; then
    g services vpc-peerings connect --service=servicenetworking.googleapis.com \
        --ranges="$PSA_RANGE" --network=default
fi

echo "bootstrap: image registry"
if ! exists artifacts repositories describe "$REGISTRY" --location="$REGION"; then
    g artifacts repositories create "$REGISTRY" --repository-format=docker \
        --location="$REGION" --description="RetroBoards app images"
fi
POLICY="$(mktemp)"
trap 'rm -f "$POLICY"' EXIT
# Keep the newest ten images; delete any other image after 30 days.
cat > "$POLICY" <<'JSON'
[
  {"name": "keep-newest-10", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 10}},
  {"name": "delete-after-30-days", "action": {"type": "Delete"}, "condition": {"olderThan": "30d"}}
]
JSON
g artifacts repositories set-cleanup-policies "$REGISTRY" --location="$REGION" \
    --policy="$(native "$POLICY")" >/dev/null

echo "bootstrap: uploads bucket"
if ! exists storage buckets describe "gs://$DATA_BUCKET"; then
    g storage buckets create "gs://$DATA_BUCKET" --location="$REGION" \
        --uniform-bucket-level-access --public-access-prevention
fi

echo "bootstrap: service accounts"
for entry in \
    "retroboards-app|RetroBoards runtime: the service and its cron jobs" \
    "retroboards-edge|RetroBoards Worker: invokes the service" \
    "retroboards-scheduler|RetroBoards Cloud Scheduler: runs the cron jobs" \
    "retroboards-deploy|RetroBoards Cloud Build: builds and rolls out images"; do
    IFS='|' read -r name display <<< "$entry"
    if ! exists iam service-accounts describe "$name@$PROJECT.iam.gserviceaccount.com"; then
        g iam service-accounts create "$name" --display-name="$display" >/dev/null
    fi
done
# The runtime reads the database, its secrets and the uploads bucket. The edge
# and scheduler accounts get run.invoker on the service and jobs in configure.sh.
retry g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$RUNTIME_SA" \
    --role=roles/cloudsql.client --condition=None >/dev/null
retry g storage buckets add-iam-policy-binding "gs://$DATA_BUCKET" \
    --member="serviceAccount:$RUNTIME_SA" --role=roles/storage.objectUser >/dev/null
# Cloud Build pushes images, deploys the service and jobs as the runtime
# account, and writes its own logs.
for role in roles/run.developer roles/logging.logWriter; do
    retry g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOY_SA" \
        --role="$role" --condition=None >/dev/null
done
retry g artifacts repositories add-iam-policy-binding "$REGISTRY" --location="$REGION" \
    --member="serviceAccount:$DEPLOY_SA" --role=roles/artifactregistry.writer >/dev/null
retry g iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
    --member="serviceAccount:$DEPLOY_SA" --role=roles/iam.serviceAccountUser >/dev/null

echo "bootstrap: generated secrets"
new_secret() { # NAME BYTES: a random hex value, piped straight into Secret Manager
    if ! exists secrets describe "$1"; then
        openssl rand -hex "$2" | tr -d '\r\n' \
            | g secrets create "$1" --replication-policy=automatic --data-file=- >/dev/null
    fi
}
new_secret retroboards-app-key 32
new_secret retroboards-db-app-password 24
new_secret retroboards-db-root-password 24
for secret in retroboards-app-key retroboards-db-app-password; do
    retry g secrets add-iam-policy-binding "$secret" --member="serviceAccount:$RUNTIME_SA" \
        --role=roles/secretmanager.secretAccessor >/dev/null
done

echo "bootstrap: database instance (creating one takes several minutes)"
if ! exists sql instances describe "$SQL_NAME"; then
    g sql instances create "$SQL_NAME" \
        --database-version=MYSQL_8_4 --edition=ENTERPRISE --tier=db-f1-micro \
        --region="$REGION" --availability-type=ZONAL \
        --storage-type=SSD --storage-size=10GB --storage-auto-increase \
        --backup-start-time=07:00 --retained-backups-count=7 \
        --enable-bin-log --retained-transaction-log-days=7 \
        --maintenance-window-day=SUN --maintenance-window-hour=8 \
        --network=default --no-assign-ip --ssl-mode=ENCRYPTED_ONLY \
        --deletion-protection
fi
if ! exists sql databases describe retroboards --instance="$SQL_NAME"; then
    g sql databases create retroboards --instance="$SQL_NAME" --charset=utf8mb4
fi

# The Cloud SQL users API, with its JSON body (and so any password) on stdin
# and the access token in a private header file. Waits for the operation.
sql_users() { # METHOD QUERY
    local header response status=0 operation
    header="$(mktemp)"
    printf 'Authorization: Bearer %s\nContent-Type: application/json\n' \
        "$(gcloud auth print-access-token | lines)" > "$header"
    response="$(curl -sS --fail-with-body -X "$1" -H @"$(native "$header")" --data-binary @- \
        "https://sqladmin.googleapis.com/v1/projects/$PROJECT/instances/$SQL_NAME/users$2")" || status=$?
    rm -f "$header"
    if [ "$status" -ne 0 ]; then
        printf 'bootstrap: Cloud SQL users API failed: %s\n' "$response" >&2
        return "$status"
    fi
    operation="$(printf '%s' "$response" | sed -n 's/.*"name": *"\([^"]*\)".*/\1/p' | head -n 1)"
    if [ -n "$operation" ]; then
        g sql operations wait "$operation" --timeout=600 >/dev/null
    fi
}
# Only the hex values generated above pass through here.
secret_value() { gcloud secrets versions access latest --secret="$1" --project="$PROJECT" | tr -d '\r\n'; }

echo "bootstrap: database users"
users="$(gcloud sql users list --instance="$SQL_NAME" --project="$PROJECT" --format='value(name)' | lines)"
if grep -qx root <<< "$users"; then
    printf '{"password":"%s"}' "$(secret_value retroboards-db-root-password)" \
        | sql_users PUT '?name=root&host=%25'
fi
# Created through the API, the app user holds cloudsqlsuperuser, as it did in
# the previous project; migrations run as this user on every deploy.
if ! grep -qx retroboards_app <<< "$users"; then
    printf '{"name":"retroboards_app","host":"%%","password":"%s"}' \
        "$(secret_value retroboards-db-app-password)" | sql_users POST ''
fi

echo "bootstrap: done. Next: build the first image, then IMAGE=<image> deploy/cloudrun/configure.sh (runbook §1a)"
