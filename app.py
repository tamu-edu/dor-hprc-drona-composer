from flask import Flask, render_template, redirect, jsonify, current_app
from flask_cors import CORS
from views.job_composer import job_composer
from views import socket_handler
from views.guard import guard_supported, resolve_retriever_limits
from views.utils import get_current_drona_dir, get_drona_root
import yaml
import os
import sys

app = Flask(__name__)

def read_app_env_file():
    """Read the APP_ENV value written by setup.sh, if present."""
    env_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env')
    if not os.path.exists(env_file):
        return None
    with open(env_file) as file:
        for line in file:
            key, _, value = line.strip().partition('=')
            if key == 'APP_ENV' and value:
                return value
    return None

def detect_env():
    env = os.environ.get('APP_ENV') or read_app_env_file()
    if env:
        return env
    path = os.getcwd()
    if "dev" in path:
        return "development"
    elif "sys" in path:
        return "production"
    else:
        return "local"

CORS(app)
env = detect_env()

def load_config(config_file='config.yml'):
    with open(config_file, 'r') as file:
        config_data = yaml.safe_load(file)
    return config_data

def config_bool(config, key, default=True):
    """A true/false setting from config.yml (also yes/no, on/off, 1/0); missing = default.
    An unrecognized value stops the app with an error naming the setting."""
    value = config.get(key, default)
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in ('true', 'yes', 'on', '1'):
            value = True
        elif normalized in ('false', 'no', 'off', '0'):
            value = False
    elif isinstance(value, int):
        value = bool(value)
    if not isinstance(value, bool):
        raise ValueError(f"{key} must be true or false, got {value!r}")
    return value

def resolve_sanitize_html(config):
    """Whether HTML from environments (allowHtml cards, html table columns) is cleaned with DOMPurify:
    `sanitize_html` in config.yml, not in the template (missing = true). false is only for sites whose own
    environments still need inline scripts or event handlers."""
    return config_bool(config, 'sanitize_html')

def resolve_env_import_enabled(config):
    """Whether users may import environments from env_repo_github: `env_import_enabled`
    in config.yml (missing = true, for config.yml files from before this setting).
    An empty env_repo_github also disables import, since there is nothing to import from.
    An unrecognized value stops the app with a clear error."""
    return config_bool(config, 'env_import_enabled') and bool(config.get('env_repo_github'))

def resolve_guard_enabled(config):
    """Whether scripts run within resource limits: `guard_enabled` in config.yml (missing = true).
    Without it only the retrievers' run time is limited."""
    enabled = config_bool(config, 'guard_enabled')
    if enabled and not guard_supported():
        print("warning: resource limits need Linux; only the run time of retrievers is limited", file=sys.stderr)
        return False
    return enabled

config_data = load_config()
config = config_data.get(env, config_data.get('local', config_data['production']))
app.config.update(config)
app.config['retriever_limits'] = resolve_retriever_limits(app.config)
app.config['guard_enabled'] = resolve_guard_enabled(app.config)
app.config['env_import_enabled'] = resolve_env_import_enabled(app.config)
app.config['sanitize_html'] = resolve_sanitize_html(app.config)
app.config['user'] = os.environ['USER']
app.config['drona_root'] = get_drona_root()

# cluster_name (lowercased by drona_cluster_name()) picks
# runtime_support/schedulers/slurm/clusters/<name>.py. Empty means auto-detect
# from Slurm's ClusterName; an existing DRONA_CLUSTER wins.
if app.config.get('cluster_name'):
    os.environ.setdefault('DRONA_CLUSTER', str(app.config['cluster_name']))

# scheduler picks runtime_support/schedulers/<name>/ (job states, cancel, submit
# output, scheduler-specific retrievers). Default slurm; an existing DRONA_SCHEDULER wins.
os.environ.setdefault('DRONA_SCHEDULER', str(app.config.get('scheduler') or 'slurm').lower())

# login_host: node where environments may run small tasks over ssh instead of a job (e.g. a
# download). Not set means there is none; an existing DRONA_LOGIN_HOST wins.
if app.config.get('login_host'):
    os.environ.setdefault('DRONA_LOGIN_HOST', str(app.config['login_host']))

# site_dir: folder with this installation's site files, one subfolder per cluster
# (<site_dir>/<cluster>/slurm_gpu_types.json, ...), written by scripts/site/ at setup.
# The setup.sh default, site/ in the installation, is ignored by git, so a git pull keeps
# it. Not set means none; an existing DRONA_SITE_DIR wins.
if app.config.get('site_dir'):
    os.environ.setdefault('DRONA_SITE_DIR', os.path.expanduser(os.path.expandvars(str(app.config['site_dir']))))


@app.context_processor
def inject_user_config():
    """Read user-scoped configuration for every rendered page request."""
    return {"current_drona_dir": get_current_drona_dir()}

app.register_blueprint(job_composer, url_prefix="/jobs/composer")

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/config")
def config_route():
    return detect_env()

if __name__ == "__main__":
    app.run(debug=True)
