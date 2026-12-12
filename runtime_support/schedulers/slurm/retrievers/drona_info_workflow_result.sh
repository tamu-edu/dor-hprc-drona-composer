#!/bin/bash
# How a finished workflow ended (drona_workflow_result), over all its jobs:
#   FAILED     a job failed, timed out, ran out of memory, or its node failed
#   CANCELLED  no job failed, but one was cancelled (by the user, or because a
#              job it depended on failed)
#   COMPLETED  every job completed
#   UNKNOWN    Slurm accounting has no record of the jobs (yet)
# drona_workflow_status stays DONE for all of these, so conditions on
# drona_workflow_status.DONE keep working; this value says how it ended.
# Meant to be fetched once, when drona_workflow_status turns DONE.
#
# JOBS: the workflow's job IDs ($drona_info_jobs), space or comma separated.
# One sacct call for all jobs. If sacct itself fails the retriever fails, so the
# page keeps the previous value instead of showing a wrong one.
read -ra JOB_LIST <<< "${JOBS//,/ }"

IDS=()
for JID in "${JOB_LIST[@]}"; do
    [[ "$JID" =~ ^[0-9]+(_[0-9]+)?$ ]] && IDS+=("$JID")
done
if [[ ${#IDS[@]} -eq 0 ]]; then
    echo "UNKNOWN"
    exit 0
fi

ids_csv=$(IFS=,; echo "${IDS[*]}")
# -X: one line per job (array tasks included), no steps
states=$(sacct -j "$ids_csv" -X -n -P -o State 2>&1)
rc=$?
if [[ $rc -ne 0 ]]; then
    echo "sacct failed (exit $rc): $states" >&2
    exit 1
fi

any_failed=false
any_cancelled=false
any_completed=false
while IFS= read -r state; do
    case "${state%% *}" in
        FAILED|TIMEOUT|OUT_OF_MEMORY|NODE_FAIL|BOOT_FAIL|DEADLINE|PREEMPTED) any_failed=true ;;
        CANCELLED) any_cancelled=true ;;
        COMPLETED) any_completed=true ;;
    esac
done <<< "$states"

if $any_failed; then
    echo "FAILED"
elif $any_cancelled; then
    echo "CANCELLED"
elif $any_completed; then
    echo "COMPLETED"
else
    echo "UNKNOWN"
fi
