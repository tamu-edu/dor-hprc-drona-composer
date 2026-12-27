---
sidebar_position: 3
---

# Installation and Configuration Reference

This page covers the full installation process and configuration details for Drona Workflow Engine.

## Prerequisites

- **Python 3.9+**
- Only for a git clone: **Git**, and **Node.js** (`^20.19`, `^22.13` or `>=24`) with **npm**. A [release package](https://github.com/tamu-edu/dor-hprc-drona-composer/releases) includes the built frontend, so it needs neither

## What `setup.sh` Does

The setup script automates the following steps:

1. **Asks for your cluster name**
2. **Creates `config.yml`** from `config.yml.template`, with the cluster name, the app's directory name and your user name filled in
3. **Asks whether to limit the resources of retriever scripts** (press Enter for the default, yes) and writes it to `config.yml` as `guard_enabled` (see the Configuration section below)
4. **Asks whether users may import environments** from the environment repository (press Enter for the default, yes) and writes it to `config.yml` as `env_import_enabled`
5. **Looks up the login node** in the Open OnDemand cluster config (`login: host:` in `/etc/ood/config/clusters.d`), asks for it when none is found (press Enter for none), and writes it to `config.yml` as `login_host`
6. **Asks for the site folder** (press Enter for `site/` in the installation, `none` for none), writes it to `config.yml` as `site_dir`, and asks whether to generate the site files now (press Enter for yes). They are written at the end of the setup, by the scripts in `scripts/site/` and `scripts/site/<scheduler>/` (see [Site files](#site-files))
7. **Asks for a deployment target** — `OOD (production)`, `OOD (development)`, or `Local (debug)` — and writes the corresponding value (`production`, `development`, or `local`) to a `.env` file as `APP_ENV`. This must match one of the top-level sections in `config.yml` (see the Configuration section below); `app.py` reads `APP_ENV` at startup to pick which section to use.
8. **Creates directories** — `environments/` for system Drona Environments and `logs/` for application logging, including the shared `logs/drona_log`, `logs/retriever_errors` and `logs/driver_usage` files
9. **Sets up a Python virtual environment** in `.venv` and installs dependencies from `requirements.txt`
10. **Installs frontend dependencies** (`npm ci`) and builds the React frontend. Skipped in a release package, which is already built

Python older than 3.9 stops the script at the start; `PYTHON=python3.11 ./setup.sh` chooses another one. When the Python version changed since the last run, `.venv` is rebuilt.

## Manual Installation

If you prefer to install manually or need to adapt the process for your system:

```bash
git clone https://github.com/tamu-edu/dor-hprc-drona-composer.git
cd dor-hprc-drona-composer

# Create required directories
mkdir -p environments logs
touch logs/drona_log logs/retriever_errors logs/driver_usage
chmod a+rw logs/drona_log logs/retriever_errors logs/driver_usage

# Create config.yml, then replace [cluster-name], [app-name] and [user-name] in it
cp config.yml.template config.yml

# Choose a deployment target — must be exactly "production", "development", or "local"
# to match a top-level section in config.yml
echo "APP_ENV=production" > .env

# Python setup
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Frontend setup (not needed in a release package)
npm ci --no-audit --no-fund
npm run build:prod:compress
```

## Upgrading

Read the release's "Upgrading" notes in the [changelog](https://github.com/tamu-edu/dor-hprc-drona-composer/blob/master/CHANGELOG.md) first.

`setup.sh` writes a new `config.yml` from the template, so keep a copy of the old one and carry over what you changed by hand. Users' own data isn't in the installation: their environments and workflows are in their Drona directories.

**Git clone:**

```bash
cp config.yml config.yml.old
git pull
./setup.sh
diff config.yml.old config.yml
mkdir -p tmp && touch tmp/restart.txt
```

**Release package:** unpack the new version next to the old one, then swap the directories. Keep the directory name, because it sets the app's URL, and put the old copy outside the Open OnDemand apps directory. Copy `environments/` (your system environments) and `site/`, if you use it, from the old copy to the new one, run `./setup.sh`, compare `config.yml` and restart the app.

## Configuration

### config.yml

The main configuration file controls application behavior. Key settings:

```yaml
development: &common_settings
  cluster_name: "MyCluster"                # Your cluster name
  scheduler: "slurm"                       # Optional: batch scheduler (default slurm)
  dashboard_url: "/pun/dev/drona-composer" # URL path for the app
  driver_scripts_path: "/path/to/machine_driver_scripts"
  env_repo_github: "https://github.com/..."  # Environment repository URL
  env_repo_ref: "drona-v2"                 # Optional: branch of the environment repository
  guard_enabled: true                      # Optional: false only limits the run time and output of retriever scripts
  retriever_limits:                        # Optional: only the limits you want to change
    memory_mb: 1024
  env_import_enabled: true                 # Optional: false hides Import; users can't import environments
  recent_workflows: 8                      # Optional: how many recent workflows the start page lists
  login_host: "login1"                     # Optional: login node for small tasks without a job
  site_dir: "/path/to/drona/site"          # Optional: site files written by scripts/site/, one folder per cluster
  service_url: "/rnode/{node}/{port}/"     # Optional: how the browser reaches a web server running in a job

production:
  <<: *common_settings
  dashboard_url: "/pun/sys/drona-composer"

# local doesn't inherit from common_settings — it's meant for running
# outside Open OnDemand entirely, so paths like driver_scripts_path are local
local:
  cluster_name: "Local"
  dashboard_url: "http://localhost:5000"
  driver_scripts_path: "./machine_driver_scripts"
  env_repo_github: "https://github.com/..."
```

The section chosen at runtime is whichever one matches `APP_ENV` (set in `.env` by `setup.sh`, or exported directly in your shell) — `development`, `production`, or `local`.

- **`cluster_name`** — Display name for the cluster, used internally and in form titles. Lowercased, it also selects the Slurm cluster profile `runtime_support/schedulers/slurm/clusters/<name>.py` (`default.py` when there is none)
- **`scheduler`** *(optional, default `slurm`)* — Selects `runtime_support/schedulers/<name>/`, which Drona uses for job states, cancelling jobs, reading the submit output and the scheduler-specific retrievers. Only `slurm` exists today; see `runtime_support/schedulers/README.md` for what another scheduler has to provide. Read once at startup (environment variable `DRONA_SCHEDULER` wins)
- The module picker has no site-wide setting: each environment sets `module_db_root` on its module element (see [Form Components → Module](../frontend/form-components#module)). The old `modules_db_path` key is no longer read and can be removed.
- **`driver_scripts_path`** — Absolute path to the `machine_driver_scripts/` directory
- **`env_repo_github`** — GitHub repository URL from which users can import environments. It can be Drona's default repository, your own fork of it, or a new repository with the same layout (see [Publishing Environments](../environments/publishing)).
- **`env_repo_ref`** *(optional, default `drona-v2`)* — Branch of `env_repo_github` to list and import environments from. If the repository doesn't have that branch, `main` is used. `main` of the default environment repository is kept for Drona versions from before this setting, which always read `main`; environments for this Drona are on `drona-v2`. See [Publishing Workflows](../environments/publishing#declaring-the-drona-version) for how environments declare the Drona version they need.
- **`guard_enabled`** *(optional, default `true`)* — Stop a [retriever script](../environments/retriever-scripts) that uses too much of the shared web node. With `false`, only its run time and output are limited. With `true`, the CPU time and memory that driver scripts use are also written to `logs/driver_usage`; a driver that uses a lot only gets a warning in its output, it is not stopped. `setup.sh` asks for this value.
- **`retriever_limits`** *(optional)* — Change one or more of the limits. They apply to a script and everything it starts:

  | Setting | Default |
  |---|---|
  | `run_time` | `10` seconds |
  | `cpu_time` | `10` seconds |
  | `memory_mb` | `512` MB |
  | `cores` | `1` |
  | `address_space_mb` | `4096` MB reserved per process; raise it for programs that reserve much more than they use, such as Java |
  | `output_mb` | `50` MB of output |

  Restart the app after a change; a wrong name or value stops the app at startup with an error naming the setting. The older `retriever_timeout` still sets the run time. How the limits work is explained in [`machine_driver_scripts/README.md`](https://github.com/tamu-edu/dor-hprc-drona-composer/blob/master/machine_driver_scripts/README.md).
- **`env_import_enabled`** *(optional, default `true`)* — Whether users can import environments from `env_repo_github`. With `false`, the **Import** tile is not shown, and the import requests (`/get_more_envs_info`, `/add_environment`) are refused with HTTP 403 without contacting the repository. Users still have the system environments and any environments they imported earlier, which they can still remove. An empty `env_repo_github` also turns import off. `setup.sh` asks for this value; if the key is missing, import is enabled. Accepts `true`/`false` (also `yes`/`no`); any other value stops the app at startup with an error naming the setting. Read once at startup, so restart the app after changing it.
- **`recent_workflows`** *(optional, default `8`)* — How many recent workflows the environments page lists, from 1 to 50.
- **`login_host`** *(optional, default none)* — A login node where environments may run small tasks, such as a download, over ssh instead of in a job. Environments get it as `DRONA_LOGIN_HOST` and must work without it. Users need ssh access to it from the Open OnDemand node without a password.
- **`site_dir`** *(optional, default none)* — A folder for this installation's site files: facts about the cluster that the Drona setup scripts in `scripts/site/` write, such as the GPU types for the GPU dropdown (`<site_dir>/<cluster>/slurm_gpu_types.json`, see [Site files](#site-files)). `setup.sh` suggests `site/` in the installation, which git ignores, so a `git pull` keeps it; any other folder works too. It has one subfolder per cluster (the lowercased `cluster_name`), so several clusters can share one folder or one git repository. Scripts get it as `DRONA_SITE_DIR`; an existing `DRONA_SITE_DIR` wins. Without it, the GPU dropdown offers no GPUs.
- **`service_url`** *(optional, default `/rnode/{node}/{port}/`)* — How the browser reaches a web server that runs in a job (TensorBoard, Jupyter, ...), shown with the [built-in service template](../frontend/form-components#built-in-template-service-frame). `{node}` and `{port}` are filled in by the server after it has checked that the job belongs to the workflow and runs on that node. The default is the Open OnDemand node proxy; the cluster's `host_regex` in `ood_portal.yml` must allow the compute nodes. An empty value turns the embedded view and its link off.

**Rarely needed settings** (not in `config.yml.template`; add them only when needed):

- **`sanitize_html`** *(default `true`)* — HTML from environments, shown by `staticText` cards with `allowHtml` and `dynamicTable` columns with `html: true`, is cleaned in the browser with DOMPurify, the same way as [JSON cards](../frontend/form-components#json-content-and-templates). Scripts, event handlers (`onclick`, `onerror`, ...), iframes and `javascript:` links are removed. Markup, `style`, `id`, links with `target` and `data-drona-*` buttons stay. This protects users from HTML in job names, file names, log lines and imported environments. Set it to `false` only if your own environments still need inline scripts or event handlers, and update those environments instead where you can. Accepts `true`/`false` (also `yes`/`no`); any other value stops the app at startup. Read once at startup.

Every retriever failure (timeout, non-zero exit, or invalid JSON) is appended to `logs/retriever_errors` as one JSON object per line, with the script, its parameters, run time, and error message. Use it to see which retrievers fail and how often; for example, repeated `drona_slurm_sstat.sh` timeouts at the same time of day point to Slurm controller load rather than a bug in the page.

### Site files

Site files hold facts about the cluster that Drona and environments read but that differ per
cluster, such as which GPU types exist and in which partitions. The scripts in `scripts/site/`
ask the cluster and write them into `<site_dir>/<cluster>/`; nothing in a running Drona writes
them. Scripts for one scheduler sit in a subfolder named after it (`scripts/site/slurm/`);
`setup.sh` offers to run the scripts in `scripts/site/` and in the subfolder for `scheduler` in
`config.yml`. Run a script again by hand after the cluster changes,
for example when new GPU nodes arrive:

```bash
scripts/site/slurm/generate_slurm_gpu_types.py --site-dir <site_dir> --cluster <cluster_name>
```

Run them as an account that sees the partitions users submit to. A re-run keeps what you edited
by hand (for the GPU types: labels, vendors, constraints and counts). `scripts/site/README.md`
lists the scripts and the file each one writes.

| File | Written by | Without it |
|---|---|---|
| `slurm_gpu_types.json` | `slurm/generate_slurm_gpu_types.py` | GPU dropdowns offer no GPUs; jobs get no GPU partition from the fallback cluster profile |
| `storage_monitor.json` | you, by hand: `{"paths": ["/project"]}` | The storage monitor checks only the working directory, `$HOME` and `$SCRATCH`; list other filesystems that jobs on your cluster use |

### Cluster-Specific Adjustments

#### User Environment Directory

Each user chooses their own Drona directory at first launch, and it is saved as `drona_dir` in `~/.drona/config.json`. Personal environments are kept in `<drona_dir>/environments`, so nothing has to be configured per cluster.

#### Temporary Directory

During a preview, the files, messages and mappings that environment functions add (`drona_add_*` in
`packages/drona_utils/core.py`) are kept in a private directory created for that preview only
(`/tmp/drona-preview-XXXXXX`, mode 0700, removed afterwards). `/tmp` is used, not `$TMPDIR`, because it should be fast local
disk. To use a different location, change `PREVIEW_TMP_ROOT` in `machine_driver_scripts/engine.py`.
