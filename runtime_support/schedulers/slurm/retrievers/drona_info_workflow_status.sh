#!/bin/bash
# Status of the whole workflow (drona_workflow_status), over all its jobs:
# RUNNING if any job is running, else PENDING if any is pending, else DONE.
#
# JOBS: the workflow's job IDs ($drona_info_jobs), space or comma separated.
# One squeue call for all jobs, shared with drona_info_slurmstatus.sh. If squeue
# fails the retriever fails, so the page keeps the previous status instead of
# switching to DONE.
source "$DRONA_RUNTIME_DIR/schedulers/slurm/drona_job_status.sh" || exit 1

IDS=$(drona_job_ids "$JOBS")
if [[ -z "$IDS" ]]; then
    echo "DONE"
    exit 0
fi
drona_job_status "$IDS"
