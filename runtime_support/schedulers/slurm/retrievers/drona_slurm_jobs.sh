#!/bin/bash
# The workflow's Slurm jobs as a table (JOBS: space-separated job ids).
# SINGLE_LINE=yes: with exactly one job, one line (id, name, state, run time) instead of the table.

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
    # Guard against non-numeric values (e.g. "UNLIMITED") and leading
    # zeros being misread as octal in arithmetic context.
    [[ $days =~ ^[0-9]+$ ]] || days=0
    [[ $a =~ ^[0-9]+$ ]] || a=0
    [[ $b =~ ^[0-9]+$ ]] || b=0
    [[ $c =~ ^[0-9]+$ ]] || c=0
    echo $(( 10#$days*86400 + 10#$a*3600 + 10#$b*60 + 10#$c ))
}

source "$DRONA_RUNTIME_DIR/schedulers/slurm/drona_job_line.sh" 2>/dev/null \
    || { pending_line() { printf '%s' "$1"; }; outcome_line() { :; }; }

: "${HTML_TEMPLATE:=$DRONA_RUNTIME_DIR/schedulers/slurm/templates/slurm-jobs-template.html}"
ROWS=""
LINE=""

# Job names are user-controlled (sbatch --job-name) and can contain HTML
# special characters; escape before embedding since the result is rendered
# with dangerouslySetInnerHTML.
escape_html() {
    local s=$1
    s="${s//&/&amp;}"
    s="${s//</&lt;}"
    s="${s//>/&gt;}"
    printf '%s' "$s"
}

# JOBS arrives as a single space-separated string (env vars cannot be arrays)
read -ra JOB_LIST <<< "${JOBS//,/ }"

for JID in "${JOB_LIST[@]}"; do
    # Fetch data: ID|UsedTime|LimitTime|State|Reason|Start|Dependency|Name
    # (name last so a "|" in it cannot shift the other fields)
    REASON=""; START=""; DEPS=""; EXITC=""
    DATA=$(squeue -j "$JID" -h -o "%i|%M|%l|%T|%r|%S|%E|%j" 2>/dev/null | head -1)
    if [[ -n "$DATA" ]]; then
        IFS="|" read -r ID USED LIMIT STATE REASON START DEPS NAME <<< "$DATA"
    else
        # Not in the queue: accounting history (strip sacct's trailing
        # delimiter only; leaves job names containing spaces intact)
        DATA=$(sacct -j "$JID" --format=JobID,Elapsed,Timelimit,State,ExitCode,JobName -n -X -p 2>/dev/null | head -1 | sed 's/|$//')
        IFS="|" read -r ID USED LIMIT STATE EXITC NAME <<< "$DATA"
    fi

    if [[ -n "$DATA" ]]; then
        # Calculate Walltime Percentage
        SEC_USED=$(parse_seconds "$USED")
        SEC_LIMIT=$(parse_seconds "$LIMIT")
        PCT=0
        [[ $SEC_LIMIT -gt 0 ]] && PCT=$(( 100 * SEC_USED / SEC_LIMIT ))
        [[ $PCT -gt 100 ]] && PCT=100

        # Define UI state
        case "$STATE" in
            RUNNING|COMPLETING|CONFIGURING) BADGE="status-running" ;;
            PENDING)   BADGE="status-pending"; PCT=0 ;;
            SUSPENDED) BADGE="status-pending" ;;
            COMPLETED) BADGE="status-completed" ;;
            CANCELLED*|PREEMPTED) BADGE="status-cancelled" ;;
            *)         BADGE="status-failed" ;;
        esac

        # Construct Table Row
        ROWS+="<tr>"
        ROWS+="<td class='job-id'>#$ID</td>"
        ROWS+="<td><span class='job-name'>$(escape_html "$NAME")</span></td>"
        ROWS+="<td>
                <div class='progress-container'><div class='progress-bar' style='width: ${PCT}%'></div></div>
                <span class='time-labels'>$USED / $LIMIT ($PCT%)</span>
              </td>"
        ROWS+="<td><span class='badge $BADGE'>$STATE</span></td>"
        ROWS+="</tr>"
        WHY=""
        if [[ "$STATE" == "PENDING" && -n "$REASON" ]]; then
            WHY=$(pending_line "$REASON" "$START" "$DEPS")
        elif [[ -n "$EXITC" ]]; then
            WHY=$(outcome_line "$STATE" "$EXITC")
        fi
        [[ -n "$WHY" ]] && ROWS+="<tr><td colspan='4' style='border-top:0;padding-top:0;color:#64748b;font-size:var(--drona-text-caption)'>&#8627; $(escape_html "$WHY")</td></tr>"

        # The same job as one line (SINGLE_LINE)
        LINE="<div style='display:flex;align-items:center;gap:10px;flex-wrap:wrap'>"
        LINE+="<span class='job-id'>#$ID</span><span class='job-name'>$(escape_html "$NAME")</span>"
        LINE+="<span class='badge $BADGE'>$STATE</span>"
        LINE+="<span style='flex:1;min-width:100px;max-width:220px'><div class='progress-container'><div class='progress-bar' style='width: ${PCT}%'></div></div></span>"
        LINE+="<span class='time-labels' style='margin-top:0'>$USED / $LIMIT ($PCT%)</span></div>"
        [[ -n "$WHY" ]] && LINE+="<div style='color:#64748b;font-size:var(--drona-text-caption);margin-top:4px'>&#8627; $(escape_html "$WHY")</div>"
    fi
done

# One job and SINGLE_LINE: the line, with the template's styles
if [[ "${SINGLE_LINE:-}" == "yes" && ${#JOB_LIST[@]} -eq 1 && -n "$LINE" ]]; then
    STYLE=$(sed -n '/<style>/,/<\/style>/p' "$HTML_TEMPLATE")
    echo "<div id=\"dc-jobs\" style=\"width: 100%; box-sizing: border-box;\">$STYLE$LINE</div>"
    exit 0
fi

# Output to stdout
CONTENT=$(cat "$HTML_TEMPLATE")
CONTENT="${CONTENT//\{\{TABLE_ROWS\}\}/$ROWS}"
echo "${CONTENT//\{\{TIMESTAMP\}\}/$(date +'%H:%M:%S')}"
