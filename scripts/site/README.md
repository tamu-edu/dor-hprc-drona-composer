# Site setup scripts

Scripts run once per Drona installation (and again when the cluster changes). Each one asks the
cluster for facts and writes a site file into `<site_dir>/<cluster>/`, where `site_dir` is set in
`config.yml` and `<cluster>` is the lowercased `cluster_name`. Drona and environments only read
these files; nothing in a running Drona writes them.

`setup.sh` asks for `site_dir` (default: `site/` in the installation, ignored by git so a
`git pull` keeps it) and then offers to run the scripts. Scripts that work with any scheduler sit
directly in this folder; scheduler-specific ones sit in a subfolder named after the scheduler
(`slurm/`), like `runtime_support/schedulers/<name>/`. `setup.sh` runs the executables in this
folder, then those in the subfolder for `scheduler` in `config.yml`, each as:

    scripts/site/[<scheduler>/]<script> --site-dir <site_dir> --cluster <cluster_name>

A cluster with another scheduler adds `scripts/site/<name>/`; `setup.sh` needs no change. The site
files themselves all go into `<site_dir>/<cluster>/`; their names start with the scheduler
(`slurm_gpu_types.json`), so files from different schedulers never collide.

Run a script by hand the same way to refresh its file, for example after new GPU nodes arrive.

| Script | Writes | Read by |
|---|---|---|
| `slurm/generate_slurm_gpu_types.py` | `slurm_gpu_types.json`: GPU types, vendors, partitions, constraints | `drona_slurm_gpu_types.sh` (GPU dropdowns), the fallback cluster profile, environments |

Written by hand, no script: `storage_monitor.json`, `{"paths": ["/project"]}`, the filesystems the
storage monitor checks besides the working directory, `$HOME` and `$SCRATCH`
(`retrieve_storage_monitor_start` in `runtime_support/drona_runtime_utils/monitoring.py`).

Notes

- Run as an account that sees the partitions users submit to; Slurm only reports what the running
  account can see.
- A re-run keeps what was edited by hand in the file (for `slurm_gpu_types.json`: labels, vendors,
  constraints and counts).
- A new script must be executable, go into `slurm/` (or another scheduler folder) when it asks the
  scheduler, name its file after the scheduler, accept `--site-dir` and `--cluster`, use only the Python
  standard library or plain shell, and write only into `<site_dir>/<cluster>/`.
