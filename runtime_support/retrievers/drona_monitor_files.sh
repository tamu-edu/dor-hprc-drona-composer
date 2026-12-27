#!/bin/bash
# Usage: drona_monitor_files.sh cpu|accelerator|storage     (environment: JOB_DIR, RUN_ID, NODE)
#
# Prints the path of the monitoring file the charts read. The name is a convention, shared
# with the monitors in job_helpers/ (tests/test_monitor_files.py checks that they agree):
#
#   drona_monitoring/cpu_<run ID>_<node>.jsonl           drona_start_cpu_monitor
#   drona_monitoring/accelerator_<run ID>_<node>.csv     drona_start_gpu_monitor_nvml, drona_start_pvc_monitor
#   drona_monitoring/storage_<run ID>_<node>.jsonl       drona_start_storage_monitor
#
# The run ID is the Slurm job ID (<array job>_<task> for a job array), or the Drona workflow ID
# (DRONA_WF_ID) when there is no job.
#
# More than one path: a whole job array (RUN_ID 123: the files of its tasks 123_1, 123_2, ...), or
# no NODE (the files of all nodes, to see whether there is any).
# No file for the run: the name used before it had the run ID (until 2026-12), if that exists.

DIR="${JOB_DIR%"${JOB_DIR##*[![:space:]]}"}/drona_monitoring"
case "$1" in
    cpu)         EXT=jsonl; OLD=(cpu_util) ;;
    accelerator) EXT=csv;   OLD=(pvc_util gpu_util) ;;
    storage)     EXT=jsonl; OLD=() ;;
    *) exit 1 ;;
esac

# Prints the arguments that are files; fails when there are none.
files() {
    local f found=1
    for f in "$@"; do [ -f "$f" ] && { printf '%s\n' "$f"; found=0; }; done
    return $found
}

if [ -n "$NODE" ]; then
    files "$DIR/$1_${RUN_ID}_$NODE.$EXT" || files "$DIR/$1_${RUN_ID}"_[0-9]*_"$NODE.$EXT" && exit 0
    for old in "${OLD[@]}"; do files "$DIR/${old}_node_$NODE.$EXT" && exit 0; done
else
    files "$DIR/$1_${RUN_ID}"_*."$EXT" && exit 0
    for old in "${OLD[@]}"; do files "$DIR/$old"_node_*."$EXT" && exit 0; done
fi
exit 0
