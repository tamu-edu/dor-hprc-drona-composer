#!/bin/bash
# Status of one job: PENDING, RUNNING or DONE (drona_status).
#
# JOBID: the selected job ($drona_job_scope). Empty when the environment has no
# job picker (or before it has loaded): then the first job of JOBS is used.
# JOBS: the workflow's job IDs ($drona_info_jobs), space or comma separated. All
# are asked for, so drona_info_workflow_status.sh can use the same squeue answer.
# If squeue fails the retriever fails: the page keeps the previous status rather
# than briefly switching a running job to its finished view.
source "$DRONA_RUNTIME_DIR/schedulers/slurm/drona_job_status.sh" || exit 1

IDS=$(drona_job_ids "$JOBS")
JOBID=$(drona_job_ids "$JOBID")
JOBID="${JOBID:-${IDS%%,*}}"
[[ -n "$JOBID" ]] || exit 0

[[ ",$IDS," == *",$JOBID,"* ]] || IDS="$JOBID"
drona_job_status "$IDS" "$JOBID"
