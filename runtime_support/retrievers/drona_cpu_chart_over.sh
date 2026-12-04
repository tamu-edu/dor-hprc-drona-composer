#!/bin/bash
# Hidden checker next to the CPU chart: OVER when any sample in this node's
# drona_monitoring/cpu_util_node_<NODE>.jsonl has cpu above 105 (% of the job's CPUs on that
# node), else OK. drona_start_cpu_monitor writes the real value, not capped at 100, so a
# value above 100 means the job uses more cores than it was allocated (no core confinement
# on the cluster) or the monitor counted the job's CPUs wrong. 105, not 100: a sample's
# interval is never exactly the sleep time, so a fully busy job can show 101-102 %.
# Files written before the cap was removed never go above 100, so they stay OK.
#
# Params: JOB_DIR, NODE

LOG="$JOB_DIR/drona_monitoring/cpu_util_node_${NODE}.jsonl"
[ -f "$LOG" ] || { echo "OK"; exit 0; }

awk 'match($0, /"cpu": *[0-9.]+/) {
         m = substr($0, RSTART, RLENGTH); sub(/^"cpu": */, "", m); v = m + 0
         if (v > 105) { found = 1; exit }
     }
     END { print (found ? "OVER" : "OK") }' "$LOG"
