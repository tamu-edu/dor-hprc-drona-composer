#!/bin/bash
set -eo pipefail
IFS=$'\n\t'

CURRENTDIR=`basename "$PWD"`

# Python for the app's virtual environment: 3.9 or newer (requirements.txt). Checked before any question
# is asked or file written. Choose another one with e.g. PYTHON=python3.11 ./setup.sh
PYTHON="${PYTHON:-python3}"
if ! "$PYTHON" -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null; then
  echo "Drona needs Python 3.9 or newer; \"$PYTHON\" is: $("$PYTHON" --version 2>&1 || true)" >&2
  echo "Choose another one, for example: PYTHON=python3.11 ./setup.sh" >&2
  exit 1
fi

# Ask which cluster this app is being deployed on
while true; do
  read -p "Enter cluster name: " CLUSTERNAME
  if [ -n "$CLUSTERNAME" ]; then
    break
  fi
  echo "Cluster name cannot be empty."
done

# CLUSTERNAME is written exactly as entered (display name, e.g. "VISION");
# drona_cluster_name() lowercases it to pick runtime_support/schedulers/slurm/clusters/<name>.py.

# Generate config.yml from its template, then replace cluster-name, app-name, user-name
cp config.yml.template config.yml
sed -i.bak -e "s/\[cluster-name\]/$CLUSTERNAME/g" -e "s/\[app-name\]/$CURRENTDIR/g" -e "s/\[user-name\]/$USER/g" config.yml

# Remove backup file during copy
rm config.yml.bak

# Ask whether retriever scripts run within resource limits (guard_enabled in config.yml). Enter keeps
# the default (yes). The limits themselves have defaults; change them with retriever_limits in config.yml.
while true; do
  read -p "Limit the resources (CPU time, memory) of retriever scripts (recommended)? [Y/n]: " GUARD
  case "${GUARD:-y}" in
    [Yy]*) GUARD_ENABLED=true;  break ;;
    [Nn]*) GUARD_ENABLED=false; break ;;
    *) echo "Please answer y or n." ;;
  esac
done
sed -i -e "s/^\(  guard_enabled: \)[a-z]*/\1$GUARD_ENABLED/" config.yml
if [ "$GUARD_ENABLED" = true ]; then
  echo "The limits are listed in config.yml (retriever_limits); uncomment them there to change one."
fi

# Ask whether users may import environments from the environment repository
# (env_import_enabled in config.yml). Enter keeps the default (yes).
while true; do
  read -p "Allow users to import environments from the environment repository? [Y/n]: " ENV_IMPORT
  case "${ENV_IMPORT:-y}" in
    [Yy]*) ENV_IMPORT_ENABLED=true;  break ;;
    [Nn]*) ENV_IMPORT_ENABLED=false; break ;;
    *) echo "Please answer y or n." ;;
  esac
done
sed -i -e "s/^\(  env_import_enabled: \)[a-z]*/\1$ENV_IMPORT_ENABLED/" config.yml

# Login node where environments may run small tasks over ssh instead of a job (login_host in
# config.yml): taken from Open OnDemand's cluster config (v2: login: host:), else asked. Enter = none.
ood_login_host() {
  local dir="${OOD_CLUSTERS_DIR:-/etc/ood/config/clusters.d}" name="${CLUSTERNAME,,}" file files
  shopt -s nullglob
  files=("$dir/$name.yml" "$dir/$name.yaml")
  for file in "${files[@]}"; do [ -r "$file" ] && break; file=""; done
  if [ -z "$file" ]; then
    files=("$dir"/*.yml "$dir"/*.yaml)
    [ "${#files[@]}" -eq 1 ] && [ -r "${files[0]}" ] || return 0  # none, or no way to tell which cluster
    file="${files[0]}"
  fi
  awk '/^[ \t]*(#|$)/ { next }
       { indent = match($0, /[^ ]/) }
       inside && indent <= inside { inside = 0 }
       /^ *login: *(#.*)?$/ { inside = indent; next }
       inside && /^ *host:/ { sub(/^ *host: */, ""); sub(/ *(#.*)?$/, ""); gsub(/["\047]/, ""); print; exit }' "$file"
}
HOST_PATTERN='^[A-Za-z0-9][A-Za-z0-9.-]*$'
LOGIN_HOST="$(ood_login_host)"
if [[ "$LOGIN_HOST" =~ $HOST_PATTERN ]]; then
  echo "Login node: $LOGIN_HOST (from the Open OnDemand cluster config; login_host in config.yml)"
else
  while true; do
    read -p "Login node for small tasks without a job, e.g. downloads (Enter for none): " LOGIN_HOST
    if [[ -z "$LOGIN_HOST" || "$LOGIN_HOST" =~ $HOST_PATTERN ]]; then
      break
    fi
    echo "That is not a host name."
  done
fi
sed -i -e "s/^\(  login_host: \)\"[^\"]*\"/\1\"$LOGIN_HOST\"/" config.yml

# Site files: facts about this cluster, such as its GPU types, that the scripts in scripts/site/
# write into <site_dir>/<cluster>/ (site_dir in config.yml). The default, site/ in this folder, is
# ignored by git, so a git pull keeps it. "none" = no site files (the GPU dropdown then offers no GPUs).
DEFAULT_SITE_DIR="$PWD/site"
read -p "Folder for site files (cluster facts such as GPU types) [$DEFAULT_SITE_DIR]: " SITE_DIR
SITE_DIR="${SITE_DIR:-$DEFAULT_SITE_DIR}"
[ "$SITE_DIR" = "none" ] && SITE_DIR=""
SITE_DIR="${SITE_DIR/#\~/$HOME}"
SITE_DIR_SED="$(printf '%s' "$SITE_DIR" | sed -e 's/[\\|&]/\\&/g')"
sed -i -e "s|^\(  site_dir: \)\"[^\"]*\"|\1\"$SITE_DIR_SED\"|" config.yml

# The scheduler (config.yml, default slurm) selects scripts/site/<scheduler>/.
SCHEDULER="$(sed -n 's/^  scheduler: *"\([^"]*\)".*/\1/p' config.yml | head -n 1)"
SCHEDULER="${SCHEDULER:-slurm}"

RUN_SITE_SCRIPTS=false
if [ -n "$SITE_DIR" ]; then
  while true; do
    read -p "Generate the site files for $CLUSTERNAME now (asks $SCHEDULER; run as an account that sees the user partitions)? [Y/n]: " ANSWER
    case "${ANSWER:-y}" in
      [Yy]*) RUN_SITE_SCRIPTS=true;  break ;;
      [Nn]*) RUN_SITE_SCRIPTS=false; break ;;
      *) echo "Please answer y or n." ;;
    esac
  done
fi

# Runs the executables directly in scripts/site/ (any scheduler), then those in
# scripts/site/<scheduler>/ (scheduler in config.yml), each with --site-dir and --cluster. A failure
# only warns: the script can be run again by hand later (e.g. as another account, or when the
# scheduler answers).
run_site_scripts() {
  local script ran=false
  for script in scripts/site/* "scripts/site/$SCHEDULER"/*; do
    [ -f "$script" ] && [ -x "$script" ] || continue
    ran=true
    echo "Site setup: $script"
    if ! "$script" --site-dir "$SITE_DIR" --cluster "$CLUSTERNAME"; then
      echo "warning: $script failed; run it again later:" >&2
      echo "  $script --site-dir \"$SITE_DIR\" --cluster \"$CLUSTERNAME\"" >&2
    fi
  done
  [ -d "scripts/site/$SCHEDULER" ] || echo "No site scripts for scheduler \"$SCHEDULER\" (scripts/site/$SCHEDULER/)."
  [ "$ran" = true ] || echo "No site files generated."
}

# Ask which environment this app should run as (matches the sections in config.yml).
# The menu shows friendlier labels, but the value written to .env/config.yml
# must stay exactly "production"/"development"/"local" to match those section names.
echo "Deployment target?"
APP_ENV_LABELS=("OOD (production)" "OOD (development)" "Local (debug)")
APP_ENV_VALUES=("production" "development" "local")
select APP_ENV_LABEL in "${APP_ENV_LABELS[@]}"; do
  if [ -n "$APP_ENV_LABEL" ]; then
    APP_ENV_CHOICE="${APP_ENV_VALUES[$((REPLY-1))]}"
    break
  else
    echo "Invalid selection. Please choose 1, 2, or 3."
  fi
done

echo "APP_ENV=$APP_ENV_CHOICE" > .env
export APP_ENV="$APP_ENV_CHOICE"

# create the environments directory
mkdir -p environments

# Log files, written by every user's app process: users can't create them in a system-wide install.
# drona_log: requests; retriever_errors: retriever failures and timeouts; driver_usage: what drivers use.
mkdir -p logs
touch logs/drona_log logs/retriever_errors logs/driver_usage
chmod a+rx logs
chmod a+rw logs/drona_log logs/retriever_errors logs/driver_usage

# venv keeps the old interpreter in an existing .venv, so start clean when the Python version changed.
python_minor() { "$1" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null || true; }
if [ -e .venv ] && [ "$(python_minor .venv/bin/python)" != "$(python_minor "$PYTHON")" ]; then
  echo "Rebuilding .venv for Python $(python_minor "$PYTHON")."
  "$PYTHON" -m venv --clear .venv
else
  "$PYTHON" -m venv .venv
fi
source .venv/bin/activate
pip install -r requirements.txt
# pip install -r requirements.txt.Python2.6.8


# Release tarballs ship a prebuilt static/dist/ and have no .git, so Node is not needed there.
# A git clone always reinstalls and rebuilds, so a pull never leaves a stale node_modules or bundle.
if [ ! -d .git ] && [ -f static/dist/main.bundle.js ]; then
  echo "Prebuilt release package detected, skipping the npm build."
else
  npm ci --no-audit --no-fund
  npm run build:prod:compress
fi

if [ "$RUN_SITE_SCRIPTS" = true ]; then
  run_site_scripts
elif [ -n "$SITE_DIR" ]; then
  echo "Site files not generated. Later, run each script in scripts/site/ and scripts/site/$SCHEDULER/ with:"
  echo "  --site-dir \"$SITE_DIR\" --cluster \"$CLUSTERNAME\"   (see scripts/site/README.md)"
fi

# Open OnDemand derives the app URL from the directory name.
case "$APP_ENV_CHOICE" in
  production)  APP_URL="/pun/sys/$CURRENTDIR" ;;
  development) APP_URL="/pun/dev/$CURRENTDIR" ;;
  *)           APP_URL="http://localhost:5000" ;;
esac
echo
echo "Setup complete. Drona will be at: $APP_URL"
