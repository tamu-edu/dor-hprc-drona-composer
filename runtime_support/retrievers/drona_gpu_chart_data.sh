#!/bin/bash
# Retriever for the `chart` schema element in schemas/manage.schema.json.
# Reads drona_monitoring/accelerator_<RUN_ID>_<NODE>.csv (see drona_monitor_files.sh), written by
# drona_start_gpu_monitor_nvml or drona_start_pvc_monitor:
#   timestamp, card (gpu0, pvc0, ...), util, mem_used, mem_total
# and returns the last MAX_POINTS samples (0 = all samples) as a JSON array of
#   {"timestamp": <epoch>, "gpu0": <util %>, "gpu0_mem": <memory used % of total>, ...}
# — the "chart" element's contract (see website/docs/environments/live-charts.md).
# Jobs that never enabled monitoring, or haven't produced a sample yet, get [], which the
# chart renders as "No data yet".
#
# Previous version (tailed gpu_util.jsonl) is kept as
# drona_gpu_utilization_retriever.sh.old.

WINDOW="${MAX_POINTS:-120}"
[[ "$WINDOW" =~ ^[0-9]+$ ]] || WINDOW=120

# NODE (drona_node_scope) is always set: no file for that node means no data, never another node's samples.
FILES=()
[ -n "$NODE" ] && mapfile -t FILES < <(bash "$(dirname "${BASH_SOURCE[0]}")/drona_monitor_files.sh" accelerator)

exec python3 - "$WINDOW" "${FILES[@]}" <<'PY'
import csv, json, os, sys
from collections import deque
from datetime import datetime

window, files = int(sys.argv[1]), sys.argv[2:]

rows = {}  # epoch second -> {series: util}
for path in files:  # one file; more for the tasks of a job array
    # Only the tail matters (unless window is 0 = all); a deque bounds memory however long the job ran.
    with open(path, newline="", errors="replace") as f:
        tail = f.readlines() if window == 0 else deque(f, maxlen=window * 16)
    for rec in csv.reader(tail):
        if len(rec) < 3:
            continue
        try:
            ts = int(datetime.strptime(rec[0].strip().split(".")[0],
                                       "%Y/%m/%d %H:%M:%S").timestamp())
            util = float(rec[2])
        except ValueError:  # partial last line, "[N/A]", etc.
            continue
        key = rec[1].strip()
        if key.isdigit():  # old file: the type of card is in its name (gpu_util_node_*, pvc_util_node_*)
            key = os.path.basename(path).split("_", 1)[0] + key
        row = rows.setdefault(ts, {})
        row[key] = util
        try:
            used, total = float(rec[3]), float(rec[4])
            if total > 0:
                row[key + "_mem"] = round(100 * used / total, 1)
        except (ValueError, IndexError):  # older CSVs without memory columns, "[N/A]"
            pass

out = [{"timestamp": ts, **rows[ts]} for ts in sorted(rows)]
if window:
    out = out[-window:]
print(json.dumps(out))
PY
