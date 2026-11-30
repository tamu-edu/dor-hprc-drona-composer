#!/bin/bash
# The workflow's Slurm jobs as a table (JOBS: space-separated job ids).
# VIEW=lines: every job as one compact row (id, name, state, run-time bar, time), aligned in a grid,
#   with a pending/outcome line under it; the same look for one job or several. With several jobs an
#   overall line comes first: "Running · 1 of 2 jobs done · 1 pending".
# SINGLE_LINE=yes: the same rows, but only with exactly one job (the table otherwise).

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
LINES=""
N_LINES=0
# Job counts per state group, for the overall line above several rows (VIEW=lines)
declare -A COUNT=([running]=0 [pending]=0 [completed]=0 [cancelled]=0 [failed]=0)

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
        # Below 1 % of the limit (e.g. 8 min of 2 days) say "< 1%" and show a sliver, not "0%"
        PCT_TXT="$PCT%"; BAR=$PCT
        if [[ $PCT -eq 0 && $SEC_USED -gt 0 ]]; then PCT_TXT="&lt; 1%"; BAR=1; fi

        # Define UI state
        case "$STATE" in
            RUNNING|COMPLETING|CONFIGURING) BADGE="status-running" ;;
            PENDING)   BADGE="status-pending"; PCT=0; PCT_TXT="0%"; BAR=0 ;;
            SUSPENDED) BADGE="status-pending" ;;
            COMPLETED) BADGE="status-completed" ;;
            CANCELLED*|PREEMPTED) BADGE="status-cancelled" ;;
            *)         BADGE="status-failed" ;;
        esac

        # A running job above 90 % of its time limit: run time and bar in amber (it may be killed soon)
        TIME_STYLE=""; BAR_STYLE=""; TIME_TIP=""
        if [[ "$BADGE" == "status-running" && $SEC_LIMIT -gt 0 && $(( 100 * SEC_USED )) -ge $(( 90 * SEC_LIMIT )) ]]; then
            TIME_STYLE="color:#b45309;font-weight:var(--drona-weight-strong);"
            BAR_STYLE="background:#f59e0b;"
            TIME_TIP=" title='Over 90 % of the time limit: the job is stopped when it reaches the limit'"
        fi

        # Construct Table Row
        ROWS+="<tr>"
        ROWS+="<td class='job-id'>#$ID</td>"
        ROWS+="<td><span class='job-name'>$(escape_html "$NAME")</span></td>"
        ROWS+="<td>
                <div class='progress-container'><div class='progress-bar' style='width: ${BAR}%;${BAR_STYLE}'></div></div>
                <span class='time-labels' style='${TIME_STYLE}'${TIME_TIP}>$USED / $LIMIT ($PCT_TXT)</span>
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

        # The same job as one grid row (VIEW=lines, SINGLE_LINE): five cells, then the reason across them
        # (width 0 / min-width 100 %: the reason wraps instead of widening the columns)
        LINES+="<span class='job-id'>#$ID</span><span class='job-name'>$(escape_html "$NAME")</span>"
        LINES+="<span><span class='badge $BADGE'>$STATE</span></span>"
        LINES+="<span><div class='progress-container'><div class='progress-bar' style='width: ${BAR}%;${BAR_STYLE}'></div></div></span>"
        LINES+="<span class='time-labels' style='margin-top:0;${TIME_STYLE}'${TIME_TIP}>$USED / $LIMIT ($PCT_TXT)</span>"
        [[ -n "$WHY" ]] && LINES+="<div style='grid-column:1 / -1;width:0;min-width:100%;margin-top:-4px;color:#64748b;font-size:var(--drona-text-caption)'>&#8627; $(escape_html "$WHY")</div>"
        N_LINES=$((N_LINES + 1))
        GROUP=${BADGE#status-}
        COUNT[$GROUP]=$(( ${COUNT[$GROUP]:-0} + 1 ))
    fi
done

# VIEW=lines, or one job with SINGLE_LINE: the rows in one grid (columns line up), with the template's styles
if [[ $N_LINES -gt 0 && ( "${VIEW:-}" == "lines" || ( "${SINGLE_LINE:-}" == "yes" && ${#JOB_LIST[@]} -eq 1 ) ) ]]; then
    STYLE=$(sed -n '/<style>/,/<\/style>/p' "$HTML_TEMPLATE")
    GRID="display:grid;grid-template-columns:max-content max-content max-content 160px max-content;gap:8px 12px;align-items:center"
    # Several jobs: one overall line first ("is the workflow done?"), in the state colours
    OVERALL=""
    if [[ $N_LINES -gt 1 ]]; then
        if   (( COUNT[failed] ));  then DOT="#dc2626"; WORD="Failed"
        elif (( COUNT[running] )); then DOT="#2563eb"; WORD="Running"
        elif (( COUNT[pending] )); then DOT="#64748b"; WORD="Pending"
        elif (( COUNT[cancelled] )) && (( ! COUNT[completed] )); then DOT="#d97706"; WORD="Cancelled"
        elif (( COUNT[cancelled] )); then DOT="#d97706"; WORD="Ended, some jobs cancelled"
        else DOT="#059669"; WORD="Completed"
        fi
        PARTS="${COUNT[completed]} of $N_LINES jobs done"
        (( COUNT[running] ))   && PARTS+=" · ${COUNT[running]} running"
        (( COUNT[pending] ))   && PARTS+=" · ${COUNT[pending]} pending"
        (( COUNT[failed] ))    && PARTS+=" · ${COUNT[failed]} failed"
        (( COUNT[cancelled] )) && PARTS+=" · ${COUNT[cancelled]} cancelled"
        OVERALL="<div style='display:flex;align-items:center;gap:7px;margin-bottom:10px;font-size:var(--drona-text-data);color:#1e293b'>"
        OVERALL+="<span style='width:8px;height:8px;border-radius:50%;background:$DOT;display:inline-block'></span>"
        OVERALL+="<b style='color:$DOT'>$WORD</b><span style='color:#64748b'>&middot; $PARTS</span></div>"
    fi
    echo "<div id=\"dc-jobs\" style=\"width: 100%; box-sizing: border-box;\">$STYLE$OVERALL<div style=\"$GRID\">$LINES</div></div>"
    exit 0
fi

# Output to stdout
CONTENT=$(cat "$HTML_TEMPLATE")
CONTENT="${CONTENT//\{\{TABLE_ROWS\}\}/$ROWS}"
echo "${CONTENT//\{\{TIMESTAMP\}\}/$(date +'%H:%M:%S')}"
