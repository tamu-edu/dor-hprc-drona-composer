#!/bin/bash
# Version dropdown options for this cluster: <env>/module_versions/<cluster>.json, built by an admin
# with runtime_support/configuration/generate_module_versions.py. Only reads a file, so the form
# never waits for "module spider".
#
# retrieverParams: none. Uses DRONA_ENV_DIR (the environment) and DRONA_CLUSTER (config.yml
# cluster_name), both set by Drona.

cluster="${DRONA_CLUSTER,,}"
file="${DRONA_ENV_DIR}/module_versions/${cluster}.json"
if [ -n "$cluster" ] && [ -n "$DRONA_ENV_DIR" ] && [ -s "$file" ]; then
    cat "$file"
else
    echo '[ { "value": "", "label": "Not configured on this cluster (see the environment README)" } ]'
fi
