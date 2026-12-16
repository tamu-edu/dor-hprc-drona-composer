#!/bin/bash
# State of a web server started in the job by drona_start_server (TensorBoard, Jupyter, ...), as JSON
# for a staticText with "format": "json" and "template": "builtin:service-frame". Reads
# drona_services/$NAME.json in the job's working directory; it never starts or stops anything, so it is
# safe to poll. It prints no URL: the server checks job and node and builds the URL (views/services.py).
#
# Requires JOB_DIR ($drona_job_dir) and NAME (the name given to retrieve_server_start); the staticText
# also passes DRONA_WORKFLOW_ID for the server's check. Optional: TITLE (shown to the user, default NAME),
# HEIGHT (embedded view height in px, default 600; 0 = link only).
#
# Output: {"state": not_started|starting|ready|ended|unavailable, "title", "job_id", "node", "port", "height"}
#
# FORMAT=state prints one word instead, for a hidden field used in conditions:
#   here  - the server is starting or running (in the job SCOPE, if SCOPE is given, e.g. $drona_job_scope)
#   other - it is starting or running in another job than SCOPE
#   none  - not started, ended or not available

TITLE="${TITLE:-$NAME}"
HEIGHT="${HEIGHT:-600}"
[[ "$HEIGHT" =~ ^[0-9]+$ ]] || HEIGHT=600

# One JSON object; values are passed as arguments, so quotes or newlines in them can't break it
emit() {
    if [ "${FORMAT:-}" = "state" ]; then
        case "$1" in
            starting|ready)
                if [ -n "${SCOPE:-}" ] && [ "${2%%_*}" != "${SCOPE%%_*}" ]; then echo other; else echo here; fi ;;
            *) echo none ;;
        esac
        return
    fi
    python3 -c '
import json, sys
state, title, job, node, port, height = sys.argv[1:7]
out = {"state": state, "title": title, "height": int(height)}
if job: out["job_id"] = job
if node: out["node"] = node
if port: out["port"] = int(port)
print(json.dumps(out))
' "$1" "$TITLE" "${2:-}" "${3:-}" "${4:-}" "$HEIGHT"
}

RECORD="$JOB_DIR/drona_services/$NAME.json"

if [[ ! "$NAME" =~ ^[A-Za-z0-9_]+$ ]] || [ -z "$JOB_DIR" ]; then
    emit unavailable
    exit 0
fi

if [ ! -f "$RECORD" ]; then
    emit not_started
    exit 0
fi

# The record is one line of JSON written by drona_start_server
read -r JOB_ID NODE PORT STATE < <(python3 -c '
import json, sys
try:
    r = json.load(open(sys.argv[1]))
    print(r.get("job_id", ""), r.get("node", ""), r.get("port", ""), r.get("state", ""))
except Exception:
    print("", "", "", "")
' "$RECORD")

if [[ ! "$PORT" =~ ^[0-9]+$ ]] || [[ ! "$NODE" =~ ^[A-Za-z0-9._-]+$ ]] || [[ ! "$JOB_ID" =~ ^[0-9_]+$ ]]; then
    emit unavailable
    exit 0
fi

JOB_STATE=$(squeue -j "$JOB_ID" -h -o "%T" 2>/dev/null | head -1)

if [ "$STATE" != "running" ] || [ "$JOB_STATE" != "RUNNING" ]; then
    emit ended "$JOB_ID"
    exit 0
fi

if ! timeout 2 bash -c "</dev/tcp/$NODE/$PORT" 2>/dev/null; then
    emit starting "$JOB_ID" "$NODE"
    exit 0
fi

emit ready "$JOB_ID" "$NODE" "$PORT"
