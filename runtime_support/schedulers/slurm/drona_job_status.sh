#!/bin/bash
# What squeue says about the jobs of a workflow. Sourced by drona_info_slurmstatus.sh, drona_info_workflow_status.sh,
# drona_job_states.sh, drona_slurm_jobs_json.sh (the JOBS card) and drona_cancelable_jobs.sh, which ask for the same list and so share one squeue call.
source "$DRONA_RUNTIME_DIR/retrievers/drona_cache.sh" || exit 1

DRONA_JOB_STATUS_SECONDS=10

# drona_job_ids <text>: the valid job IDs in a space or comma separated list, comma separated
drona_job_ids() {
    local id ids=()
    for id in ${1//,/ }; do
        [[ "$id" =~ ^[0-9]+(_[0-9]+)?$ ]] && ids+=("$id")
    done
    (IFS=,; echo "${ids[*]}")
}

# _drona_squeue_rows <user> <ids>: one row per job (or array task) that is not finished:
# ID|State|UsedTime|LimitTime|Reason|Start|Dependency|Nodes|Name (name last so a "|" in it cannot shift fields)
# With -u the controller sends only this user's jobs; -j with several IDs alone would fetch the whole queue.
# For a single ID that squeue no longer knows it fails with "Invalid job id": that job has finished. Any
# other failure says nothing about the jobs, so it is passed on.
_drona_squeue_rows() {
    local rows code
    rows=$(squeue -h -u "$1" -j "$2" -o "%i|%T|%M|%l|%r|%S|%E|%N|%j" 2>&1)
    code=$?
    if [[ $code -ne 0 ]]; then
        [[ "$rows" == *"Invalid job id"* ]] && return 0
        echo "squeue failed (exit $code): $rows" >&2
        return 1
    fi
    printf '%s\n' "$rows"
}

# drona_job_rows <ids>: these rows, at most DRONA_JOB_STATUS_SECONDS old; fails when squeue fails
drona_job_rows() {
    drona_cached "$DRONA_JOB_STATUS_SECONDS" _drona_squeue_rows "$(id -un)" "$1"
}

# drona_is_job <row id> <job id>: the row is this job, or a part of it. 123 has the array tasks 123_4 and
# 123_[5-9]; task 123_4 matches the waiting rest 123_[...]; 123+0 is a part of a heterogeneous job
drona_is_job() {
    [[ "$1" == "$2" || "$1" == "$2"_* || "$1" == "$2"+* || ( "$2" == *_* && "$1" == "${2%%_*}_["* ) ]]
}

# drona_rows_status <rows> [job id]: RUNNING if any of the jobs runs, else PENDING if any waits, else DONE;
# over all rows, or only for the given job (all tasks of a job array).
drona_rows_status() {
    local id state status=DONE
    while IFS='|' read -r id state _; do
        [[ -z "$2" ]] || drona_is_job "$id" "$2" || continue
        case "$state" in
            RUNNING|COMPLETING|CONFIGURING|SUSPENDED) status=RUNNING; break ;;
            PENDING) status=PENDING ;;
        esac
    done <<< "$1"
    echo "$status"
}

# drona_job_status <ids> [job id]: the same, asked from squeue; fails when squeue fails
drona_job_status() {
    local rows
    rows=$(drona_job_rows "$1") || return 1
    drona_rows_status "$rows" "$2"
}
