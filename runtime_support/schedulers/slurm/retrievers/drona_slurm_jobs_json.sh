#!/bin/bash
# JSON version of drona_slurm_jobs.sh, for a staticText with "format": "json" and
# "template": "slurm-jobs-json-template.html". Prints data only; the template does the HTML.
# JOBS: space- or comma-separated job ids. One squeue call for all of them, shared with the status retrievers,
# and one sacct call for the jobs squeue no longer has.
# VIEW=lines: every job as one compact row; SINGLE_LINE=yes: rows only with exactly one job.
#
# Output:
# { "lines": bool, "timestamp": "HH:MM:SS",
#   "overall": {"group","word","parts"} (only with lines and several jobs),
#   "jobs": [ {"id","name","state","group","bar","pct","used","limit","near_limit","why"} ] }
# group is one of running, pending, completed, cancelled, failed (the colour in the template).

# Convert Slurm time strings (D-HH:MM:SS, HH:MM:SS, MM:SS, SS) to total seconds
parse_seconds() {
    local val=$1 days=0 a=0 b=0 c=0
    if [[ $val == *-* ]]; then
        days=${val%%-*}
        val=${val#*-}
    fi
    IFS=: read -r a b c <<< "$val"
    if [[ -z $c ]]; then
        if [[ -z $b ]]; then c=$a; a=0; b=0
        else c=$b; b=$a; a=0
        fi
    fi
    [[ $days =~ ^[0-9]+$ ]] || days=0
    [[ $a =~ ^[0-9]+$ ]] || a=0
    [[ $b =~ ^[0-9]+$ ]] || b=0
    [[ $c =~ ^[0-9]+$ ]] || c=0
    echo $(( 10#$days*86400 + 10#$a*3600 + 10#$b*60 + 10#$c ))
}

# A JSON string: escape backslash, quote and control characters. No HTML escaping:
# the template escapes values when it renders them.
json_str() {
    local s=$1
    s=${s//\\/\\\\}
    s=${s//\"/\\\"}
    s=${s//$'\n'/\\n}
    s=${s//$'\r'/\\r}
    s=${s//$'\t'/\\t}
    s=$(printf '%s' "$s" | tr -d '\000-\010\013\014\016-\037')
    printf '"%s"' "$s"
}

source "$DRONA_RUNTIME_DIR/schedulers/slurm/drona_job_line.sh" 2>/dev/null \
    || { pending_line() { printf '%s' "$1"; }; outcome_line() { :; }; }
source "$DRONA_RUNTIME_DIR/schedulers/slurm/drona_job_status.sh" || exit 1

JOBS_JSON=""
N=0
declare -A COUNT=([running]=0 [pending]=0 [completed]=0 [cancelled]=0 [failed]=0)

IDS=$(drona_job_ids "$JOBS")
read -ra JOB_LIST <<< "${IDS//,/ }"

# first_row <job id> <rows>: the first row of this job
first_row() {
    local row
    while IFS= read -r row; do
        drona_is_job "${row%%|*}" "$1" && { printf '%s' "$row"; return; }
    done <<< "$2"
}

# Without an answer from squeue the accounting database may still know the jobs
SQUEUE_ROWS=""
[[ -n "$IDS" ]] && SQUEUE_ROWS=$(drona_job_rows "$IDS" 2>/dev/null)
FINISHED=()
for JID in "${JOB_LIST[@]}"; do
    [[ -n "$(first_row "$JID" "$SQUEUE_ROWS")" ]] || FINISHED+=("$JID")
done
SACCT_ROWS=""
if [[ ${#FINISHED[@]} -gt 0 ]]; then
    SACCT_ROWS=$(sacct -j "$(IFS=,; echo "${FINISHED[*]}")" --format=JobID,Elapsed,Timelimit,State,ExitCode,JobName -n -X -P 2>/dev/null)
fi

for JID in "${JOB_LIST[@]}"; do
    REASON=""; START=""; DEPS=""; EXITC=""
    DATA=$(first_row "$JID" "$SQUEUE_ROWS")
    if [[ -n "$DATA" ]]; then
        IFS="|" read -r ID STATE USED LIMIT REASON START DEPS _ NAME <<< "$DATA"
    else
        DATA=$(first_row "$JID" "$SACCT_ROWS")
        IFS="|" read -r ID USED LIMIT STATE EXITC NAME <<< "$DATA"
    fi
    [[ -n "$DATA" ]] || continue

    SEC_USED=$(parse_seconds "$USED")
    SEC_LIMIT=$(parse_seconds "$LIMIT")
    PCT=0
    [[ $SEC_LIMIT -gt 0 ]] && PCT=$(( 100 * SEC_USED / SEC_LIMIT ))
    [[ $PCT -gt 100 ]] && PCT=100
    # Below 1 % of the limit say "< 1%" and show a sliver, not "0%"
    PCT_TXT="$PCT%"; BAR=$PCT
    if [[ $PCT -eq 0 && $SEC_USED -gt 0 ]]; then PCT_TXT="< 1%"; BAR=1; fi

    case "$STATE" in
        RUNNING|COMPLETING|CONFIGURING) GROUP=running ;;
        PENDING)   GROUP=pending; PCT_TXT="0%"; BAR=0 ;;
        SUSPENDED) GROUP=pending ;;
        COMPLETED) GROUP=completed ;;
        CANCELLED*|PREEMPTED) GROUP=cancelled ;;
        *)         GROUP=failed ;;
    esac

    # A running job above 90 % of its time limit (it may be stopped soon)
    NEAR=false
    if [[ $GROUP == running && $SEC_LIMIT -gt 0 && $(( 100 * SEC_USED )) -ge $(( 90 * SEC_LIMIT )) ]]; then
        NEAR=true
    fi

    WHY=""
    if [[ "$STATE" == "PENDING" && -n "$REASON" ]]; then
        WHY=$(pending_line "$REASON" "$START" "$DEPS")
    elif [[ -n "$EXITC" ]]; then
        WHY=$(outcome_line "$STATE" "$EXITC")
    fi

    [[ -n "$JOBS_JSON" ]] && JOBS_JSON+=","
    JOBS_JSON+="{\"id\":$(json_str "$ID"),\"name\":$(json_str "$NAME"),\"state\":$(json_str "$STATE")"
    JOBS_JSON+=",\"group\":\"$GROUP\",\"bar\":$BAR,\"pct\":$(json_str "$PCT_TXT")"
    JOBS_JSON+=",\"used\":$(json_str "$USED"),\"limit\":$(json_str "$LIMIT"),\"near_limit\":$NEAR"
    JOBS_JSON+=",\"why\":$(json_str "$WHY")}"
    N=$((N + 1))
    COUNT[$GROUP]=$(( ${COUNT[$GROUP]:-0} + 1 ))
done

LINES=false
if [[ "${VIEW:-}" == "lines" || ( "${SINGLE_LINE:-}" == "yes" && ${#JOB_LIST[@]} -eq 1 ) ]]; then
    LINES=true
fi

# Several jobs in the lines view: one overall line first ("is the workflow done?")
OVERALL=""
if [[ $LINES == true && $N -gt 1 ]]; then
    if   (( COUNT[failed] ));  then G=failed;    WORD="Failed"
    elif (( COUNT[running] )); then G=running;   WORD="Running"
    elif (( COUNT[pending] )); then G=pending;   WORD="Pending"
    elif (( COUNT[cancelled] )) && (( ! COUNT[completed] )); then G=cancelled; WORD="Cancelled"
    elif (( COUNT[cancelled] )); then G=cancelled; WORD="Ended, some jobs cancelled"
    else G=completed; WORD="Completed"
    fi
    PARTS="${COUNT[completed]} of $N jobs done"
    (( COUNT[running] ))   && PARTS+=" · ${COUNT[running]} running"
    (( COUNT[pending] ))   && PARTS+=" · ${COUNT[pending]} pending"
    (( COUNT[failed] ))    && PARTS+=" · ${COUNT[failed]} failed"
    (( COUNT[cancelled] )) && PARTS+=" · ${COUNT[cancelled]} cancelled"
    OVERALL=",\"overall\":{\"group\":\"$G\",\"word\":$(json_str "$WORD"),\"parts\":$(json_str "$PARTS")}"
fi

printf '{"lines":%s,"timestamp":"%s"%s,"jobs":[%s]}\n' "$LINES" "$(date +'%H:%M:%S')" "$OVERALL" "$JOBS_JSON"
