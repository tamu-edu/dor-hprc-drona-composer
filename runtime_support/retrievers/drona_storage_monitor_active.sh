#!/bin/bash
# Hidden checker for the storage part of the Manage page (forms/drona_info_storage.json): ACTIVE once
# drona_start_storage_monitor has written a sample on any node of the run, INACTIVE while it is on but
# has none yet, OFF when the job has no storage monitor (the page then stops asking).
# Params: JOB_DIR, RUN_ID (see drona_monitor_files.sh)
while IFS= read -r f; do
    if [ -s "$f" ]; then
        echo "ACTIVE"
        exit 0
    fi
done < <(NODE= bash "$(dirname "${BASH_SOURCE[0]}")/drona_monitor_files.sh" storage)

DIR="${JOB_DIR%"${JOB_DIR##*[![:space:]]}"}"
[ -f "$DIR/.drona/drona_start_storage_monitor" ] && { echo "INACTIVE"; exit 0; }
echo "OFF"
