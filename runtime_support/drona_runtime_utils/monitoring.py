#!/usr/bin/env python3

import json
import os
import shlex

from drona_utils import drona_add_additional_file

# runtime_support/ (this package lives in runtime_support/drona_runtime_utils/)
_RUNTIME_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Monitor scripts are copied into this subdirectory of the workflow directory
# (hidden from the preview), so a rerun of run.sh from a login node still works.
_HELPER_DIR = ".drona"


# Seconds between monitor samples. The form's CPU/GPU monitor dropdowns hold the interval itself
# ("" = Off, else 5/10/30/60). Older forms had a checkbox ("yes"/"Yes") plus a separate interval;
# those still work: the interval argument is used then, else the default.
_DEFAULT_INTERVAL = 10
_ALLOWED_INTERVALS = (5, 10, 30, 60)
_OFF = ("", "0", "off", "no", "false", "none")


def _monitor_interval(value=None):
    if isinstance(value, dict):
        value = value.get("value")
    try:
        seconds = int(str(value).strip())
    except (TypeError, ValueError):
        return _DEFAULT_INTERVAL
    return seconds if seconds in _ALLOWED_INTERVALS else _DEFAULT_INTERVAL


def _monitor_seconds(setting, interval=None):
    """Sample interval in seconds, or None when the monitor is off. An unset field (None, or the
    bare "$name" of a field the form does not have) counts as off."""
    if isinstance(setting, dict):
        setting = setting.get("value")
    text = "" if setting is None else str(setting).strip()
    if text.lower() in _OFF or text.startswith("$"):
        return None
    if text.isdigit():
        return _monitor_interval(text)
    return _monitor_interval(interval)


def _add_helper(script, preview_name):
    drona_add_additional_file(
        os.path.join(_RUNTIME_DIR, "job_helpers", script), preview_name,
        preview_order=-1, name=_HELPER_DIR + "/" + script)


def retrieve_gpu_monitor_start_nvml(gpu, monitor, interval=None):
    seconds = _monitor_seconds(monitor, interval)
    if seconds is None or not gpu or gpu == "none":
        return ""

    _add_helper("drona_start_gpu_monitor_nvml", "GPU Monitor Script")
    _add_helper("drona_gpu_nvml_sampler.py", "GPU Monitor Sampler")

    return (
        f"bash {_HELPER_DIR}/drona_start_gpu_monitor_nvml {seconds} & DRONA_GPU_MONITOR_PID=$!  "
        "# GPU utilization monitor. DO NOT REMOVE."
    )


def retrieve_gpu_monitor_stop(gpu, monitor):
    if _monitor_seconds(monitor) is None or not gpu or gpu == "none":
        return ""

    return "kill \"$DRONA_GPU_MONITOR_PID\" 2>/dev/null  # Stop GPU utilization monitor. DO NOT REMOVE."


def _pvc_monitor_seconds(gpu, monitor):
    """Seconds between samples (at least 10: the limit of the PVC monitor), or None: off, or not a PVC job."""
    seconds = _monitor_seconds(monitor)
    if seconds is None or str(gpu or "").strip().lower() != "pvc":
        return None
    return max(seconds, 10)


def retrieve_pvc_monitor_start(gpu, monitor):
    seconds = _pvc_monitor_seconds(gpu, monitor)
    if seconds is None:
        return ""

    _add_helper("drona_start_pvc_monitor", "PVC Monitor Script")

    return (
        f"bash {_HELPER_DIR}/drona_start_pvc_monitor {seconds} & DRONA_PVC_MONITOR_PID=$!  "
        "# PVC utilization monitor. DO NOT REMOVE."
    )


def retrieve_pvc_monitor_stop(gpu, monitor):
    if _pvc_monitor_seconds(gpu, monitor) is None:
        return ""

    return "kill \"$DRONA_PVC_MONITOR_PID\" 2>/dev/null  # Stop PVC utilization monitor. DO NOT REMOVE."


def retrieve_cpu_monitor_start(monitor, interval=None):
    seconds = _monitor_seconds(monitor, interval)
    if seconds is None:
        return ""

    _add_helper("drona_start_cpu_monitor", "CPU Monitor Script")

    return (
        f"bash {_HELPER_DIR}/drona_start_cpu_monitor {seconds} & DRONA_CPU_MONITOR_PID=$!  "
        "# CPU utilization monitor. DO NOT REMOVE."
    )


def retrieve_cpu_monitor_stop(monitor):
    if _monitor_seconds(monitor) is None:
        return ""

    return "kill \"$DRONA_CPU_MONITOR_PID\" 2>/dev/null  # Stop CPU utilization monitor. DO NOT REMOVE."


# Storage monitor: seconds between checks ("" = Off). Longer than the other monitors: one check takes
# up to 30 s when storage hangs, and the problems it looks for last minutes.
_STORAGE_INTERVALS = (60, 120, 300, 600)
_STORAGE_DEFAULT = 300


def _storage_seconds(monitor):
    if isinstance(monitor, dict):
        monitor = monitor.get("value")
    text = "" if monitor is None else str(monitor).strip()
    if text.lower() in _OFF or text.startswith("$"):
        return None
    try:
        seconds = int(text)
    except ValueError:
        return _STORAGE_DEFAULT
    return seconds if seconds in _STORAGE_INTERVALS else _STORAGE_DEFAULT


def _storage_site_paths():
    """Filesystems every job's storage monitor also checks, besides the working directory, $HOME and
    $SCRATCH: {"paths": ["/project"]} in $DRONA_SITE_DIR/<cluster>/storage_monitor.json. [] without it."""
    site = os.environ.get("DRONA_SITE_DIR", "").strip()
    cluster = os.environ.get("DRONA_CLUSTER", "").strip().lower()
    if not site or not cluster:
        return []
    try:
        with open(os.path.join(os.path.expanduser(site), cluster, "storage_monitor.json"), encoding="utf-8") as f:
            paths = json.load(f)["paths"]
    except (OSError, ValueError, KeyError, TypeError):
        return []
    if not isinstance(paths, list):
        return []
    return [p for p in paths if isinstance(p, str) and p.startswith("/") and ":" not in p and p.isprintable()]


def retrieve_storage_monitor_start(monitor):
    seconds = _storage_seconds(monitor)
    if seconds is None:
        return ""

    _add_helper("drona_start_storage_monitor", "Storage Monitor Script")

    paths = _storage_site_paths()
    extra = "DRONA_STORAGE_PATHS=" + shlex.quote(":".join(paths)) + " " if paths else ""
    return (
        f"{extra}bash {_HELPER_DIR}/drona_start_storage_monitor {seconds} & DRONA_STORAGE_MONITOR_PID=$!  "
        "# Storage monitor. DO NOT REMOVE."
    )


def retrieve_storage_monitor_stop(monitor):
    if _storage_seconds(monitor) is None:
        return ""

    return "kill \"$DRONA_STORAGE_MONITOR_PID\" 2>/dev/null  # Stop storage monitor. DO NOT REMOVE."
