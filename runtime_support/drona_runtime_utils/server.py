#!/usr/bin/env python3

import os
import re
import shlex

from drona_utils import drona_add_additional_file

# runtime_support/ (this package lives in runtime_support/drona_runtime_utils/)
_RUNTIME_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _server_pid_var(name):
    return f"DRONA_SERVER_{name.upper()}_PID"


def retrieve_server_start(name, command):
    """Job-script lines that start a web server next to the job's commands.

    `command` runs with bash -c on the node running the job script and must
    listen on $DRONA_SERVER_PORT. Where it listens is recorded in
    drona_services/<name>.json; show it on the Manage form with the
    drona_service_status.sh retriever (NAME=<name>). Pair with
    retrieve_server_stop(name) after the user's commands."""
    if not re.fullmatch(r"[A-Za-z0-9_]+", name or "") or not command:
        return ""

    drona_add_additional_file(
        os.path.join(_RUNTIME_DIR, "job_helpers", "drona_start_server"), "Server Script")

    return (
        f"# Start the {name} server (recorded in drona_services/{name}.json, shown on the Manage form). DO NOT REMOVE.\n"
        "chmod +x drona_start_server\n"
        f"./drona_start_server {name} {shlex.quote(command)} &\n"
        f"{_server_pid_var(name)}=$!"
    )


def retrieve_server_stop(name):
    if not re.fullmatch(r"[A-Za-z0-9_]+", name or ""):
        return ""

    return (
        f"# Stop the {name} server. DO NOT REMOVE.\n"
        f"kill \"${_server_pid_var(name)}\" 2>/dev/null"
    )
