#!/bin/bash
# Slurm accounts the current user can charge on this cluster, as dropdown options, default account first:
#   [ { "value": "<account>", "label": "<account> (default)" },
#     { "value": "<account>", "label": "<account>" }, ... ]
# Used by the Account field in forms/drona_slurm_resources.json.
#
# Plain Slurm accounting (sacctmgr), so it works on any cluster with slurmdbd. Associations are limited to
# Slurm's own ClusterName, because one accounting database can serve several clusters.
# Without accounting (or when sacctmgr fails) it prints [] and the empty field means the default account.

cluster="$(scontrol show config 2>/dev/null | awk -F'= *' '/^ClusterName/ {print $2; exit}')"
cluster_arg=()
[ -n "$cluster" ] && cluster_arg=("cluster=$cluster")

accounts="$(sacctmgr -nP show assoc user="$USER" "${cluster_arg[@]}" format=account 2>/dev/null | sed '/^$/d' | sort -u)"
default="$(sacctmgr -nP show user "$USER" format=defaultaccount 2>/dev/null | head -n 1)"

{
  # default first, if it is one of the listed accounts
  if [ -n "$default" ] && printf '%s\n' "$accounts" | grep -qxF "$default"; then
    printf '%s\t%s (default)\n' "$default" "$default"
  fi
  printf '%s\n' "$accounts" | while IFS= read -r acct; do
    [ -z "$acct" ] || [ "$acct" = "$default" ] && continue
    printf '%s\t%s\n' "$acct" "$acct"
  done
} | python3 -c '
import json, sys
rows = [line.rstrip("\n").split("\t", 1) for line in sys.stdin if "\t" in line]
print(json.dumps([{"value": v, "label": l} for v, l in rows]))
'
exit 0
