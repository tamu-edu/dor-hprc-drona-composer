#!/bin/bash
# Status of the selected job and of the whole workflow from one squeue answer, for a hidden element with "outputs"
# (forms/drona_info_status.json). Prints
#   {"job": "RUNNING", "workflow": "RUNNING", "jobs": "123:RUNNING 124:DONE", "count": "2", "nodes": "3066839698"}
# job:      PENDING, RUNNING or DONE for the selected job
# workflow: RUNNING if any job is running, else PENDING if any is pending, else DONE
# jobs:     the status of every job; changes when any of them does, so other elements can refresh on it
# count:    the number of jobs
# nodes:    changes when the nodes of the selected job do (a job array gets more as tasks start); empty without nodes
#
# JOBS: the workflow's job IDs ($drona_info_jobs), space or comma separated.
# JOBID: the selected job ($drona_job_scope); empty (no job picker, or not loaded yet): the first of JOBS.
# If squeue fails the retriever fails: the page keeps the previous statuses.
source "$DRONA_RUNTIME_DIR/schedulers/slurm/drona_job_status.sh" || exit 1

IDS=$(drona_job_ids "$JOBS")
JOBID=$(drona_job_ids "$JOBID")
JOBID="${JOBID:-${IDS%%,*}}"

JOB=""
NODES=""
if [[ -n "$JOBID" ]]; then
    ASK="$IDS"
    [[ ",$IDS," == *",$JOBID,"* ]] || ASK="$JOBID"   # still the job of the previous workflow
    ROWS=$(drona_job_rows "$ASK") || exit 1
    JOB=$(drona_rows_status "$ROWS" "$JOBID")
    while IFS='|' read -r ID _ _ _ _ _ _ ON _; do
        [[ -n "$ON" ]] && drona_is_job "$ID" "$JOBID" && NODES+="$ON"$'\n'
    done <<< "$ROWS"
    # A checksum: the list can be long, and only a change matters
    [[ -n "$NODES" ]] && NODES=$(sort -u <<< "$NODES" | cksum | cut -d' ' -f1)
fi

WORKFLOW=DONE
STATES=()
if [[ -n "$IDS" ]]; then
    ROWS=$(drona_job_rows "$IDS") || exit 1
    WORKFLOW=$(drona_rows_status "$ROWS")
    for ID in ${IDS//,/ }; do
        STATES+=("$ID:$(drona_rows_status "$ROWS" "$ID")")
    done
fi

printf '{"job":"%s","workflow":"%s","jobs":"%s","count":"%d","nodes":"%s"}\n' "$JOB" "$WORKFLOW" "${STATES[*]}" "${#STATES[@]}" "$NODES"
