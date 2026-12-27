#!/bin/bash
# Options for the "Slurm Actions" checkbox group in schemas/manage.schema.json.
# Lists this workflow's jobs that can still be cancelled (pending/running/...)
# as a JSON array of {"value": <jobid>, "label": <text>}.
#
# Requires JOBS: the workflow's job IDs, space or comma separated (retriever
# params arrive as one string). Uses the squeue answer of the status retrievers.
# Finished jobs are not in squeue, so they never show up. If squeue fails the
# retriever fails: the page keeps the list and what is ticked in it.
source "$DRONA_RUNTIME_DIR/schedulers/slurm/drona_job_status.sh" || exit 1

IDS=$(drona_job_ids "$JOBS")
[[ -n "$IDS" ]] || { echo "[]"; exit 0; }
ROWS=$(drona_job_rows "$IDS") || exit 1

OUT=""
for JID in ${IDS//,/ }; do
    while IFS='|' read -r ID STATE _; do
        drona_is_job "$ID" "$JID" || continue
        # plain and array-task IDs only (same rule the driver applies)
        [[ "$ID" =~ ^[0-9]+(_[0-9]+)?$ ]] || continue
        case "$STATE" in
            PENDING|RUNNING|SUSPENDED|CONFIGURING) ;;
            *) continue ;;
        esac
        [[ -n "$OUT" ]] && OUT+=","
        OUT+="{\"value\":\"$ID\",\"label\":\"Cancel $ID\"}"
    done <<< "$ROWS"
done

echo "[$OUT]"
