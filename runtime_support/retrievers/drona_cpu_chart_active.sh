#!/bin/bash
# Hidden checker for schemas/manage.schema.json — the "CPU Utilization" chart
# is only shown once this reports ACTIVE, i.e. drona_start_cpu_monitor has
# actually written at least one sample. Same reasoning as
# drona_gpu_chart_active.sh: checked instead of the create-time
# checkbox value, which no longer exists once Manage's own form is open, and
# fails closed correctly if monitoring was enabled but never actually
# produced data.

# Any node of the run. Params: JOB_DIR, RUN_ID (see drona_monitor_files.sh)
while IFS= read -r f; do
    if [ -s "$f" ]; then
        echo "ACTIVE"
        exit 0
    fi
done < <(NODE= bash "$(dirname "${BASH_SOURCE[0]}")/drona_monitor_files.sh" cpu)
echo "INACTIVE"
