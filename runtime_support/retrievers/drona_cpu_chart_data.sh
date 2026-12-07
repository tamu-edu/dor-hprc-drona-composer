#!/bin/bash
# Retriever for the `chart` schema element in schemas/manage.schema.json.
# Tails drona_monitoring/cpu_<RUN_ID>_<NODE>.jsonl (see drona_monitor_files.sh; written by drona_start_cpu_monitor, one file
# per node) and wraps the last WINDOW lines (all lines if MAX_POINTS=0) as a JSON array — the "chart" element's
# tail-based contract (see website/docs/environments/live-charts.md). Jobs
# that never enabled monitoring, or haven't produced a sample yet, just get
# an empty array back, which the chart renders as "No data yet".

WINDOW="${MAX_POINTS:-120}"
# NODE is always set (drona_node_scope is a required, auto-selected form component).
# Only that node's own file is read: no file means no data, never another node's samples.
mapfile -t LOGS < <(bash "$(dirname "${BASH_SOURCE[0]}")/drona_monitor_files.sh" cpu)

[[ "$WINDOW" =~ ^[0-9]+$ ]] || WINDOW=120

[ -n "$NODE" ] && [ ${#LOGS[@]} -gt 0 ] || { echo "[]"; exit 0; }

# More than one file: the tasks of a job array, put in order of time ({"timestamp":N,...)
if [ ${#LOGS[@]} -gt 1 ]; then sort -s -t: -k2,2n "${LOGS[@]}"; else cat "${LOGS[0]}"; fi |
    if [ "$WINDOW" -eq 0 ]; then cat; else tail -n "$WINDOW"; fi | paste -sd ',' - | sed 's/^/[/;s/$/]/'
