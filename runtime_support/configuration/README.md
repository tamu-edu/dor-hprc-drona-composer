# runtime_support/configuration

Admin scripts that build an environment's per-cluster data files. They are run by hand, once per
cluster (and again when the software changes), never by the app. Generic code only: the files they
write belong with the environment (or, later, the site directory), never in runtime_support.

| Script | Writes | Read by |
|---|---|---|
| `generate_module_versions.py MODULE -o <env>/module_versions` | `<env>/module_versions/<cluster>.json`: the module's versions, newest first, each with the modules to load first | `retrievers/drona_module_versions.sh` (a version `dynamicSelect`) |

`generate_module_versions.py` needs Lmod (it parses `module spider`). The cluster name is
`--cluster`, else `$DRONA_CLUSTER` (`cluster_name` in config.yml, lowercased).

Using it in an environment:
```json
"version": { "type": "dynamicSelect", "label": "Version", "name": "version",
             "retriever": "drona_module_versions.sh", "autoSelect": "first" }
```
and `module load [VERSION]` in the job script (the value is the full `module load` argument).
