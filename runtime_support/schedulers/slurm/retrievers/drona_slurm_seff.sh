#!/bin/bash
# Old name of drona_slurm_efficiency.sh (job efficiency, now from sacct instead of seff).
# Kept so forms that still name drona_slurm_seff.sh keep working. Same params: JOBIDS, VIEW.
exec bash "$(dirname "$(readlink -f "$0")")/drona_slurm_efficiency.sh" "$@"
