"""Reads the CPU and accelerator monitoring files of a job, for builtin:monitor_data and builtin:cpu_over.

Same files and same output as retrievers/drona_cpu_chart_data.sh, drona_gpu_chart_data.sh and drona_cpu_chart_over.sh;
tests/test_monitor_data.py checks that. The file names are explained in retrievers/drona_monitor_files.sh.
"""
import glob
import json
import os
import re
import stat
from datetime import datetime

# kind: (extension, names used before the run ID was in the name)
KINDS = {"cpu": ("jsonl", ("cpu_util",)), "accelerator": ("csv", ("pvc_util", "gpu_util"))}
DEFAULT_POINTS = 120
MAX_BYTES = 50 << 20  # read from one file
_LINE_BYTES = 400     # more than any line the monitors write
_CARDS = 16           # lines per sample in an accelerator file, at most

_NAME = re.compile(r"[\w.-]+")  # a run ID or node name: never a path


def monitor_files(job_dir, kind, run_id, node):
    """The node's file of this run; several for a whole job array; else the file with an old name."""
    if not (_NAME.fullmatch(run_id) and _NAME.fullmatch(node)):
        return []
    folder = os.path.join(job_dir.rstrip(), "drona_monitoring")
    ext, old_names = KINDS[kind]

    def path(name):
        return os.path.join(folder, f"{name}.{ext}")

    array_tasks = os.path.join(glob.escape(folder), f"{kind}_{run_id}_[0-9]*_{node}.{ext}")
    for paths in ([path(f"{kind}_{run_id}_{node}")], sorted(glob.glob(array_tasks)),
                  *([path(f"{name}_node_{node}")] for name in old_names)):
        found = [p for p in paths if os.path.isfile(p)]
        if found:
            return found
    return []


def last_lines(path, count):
    """The last `count` lines (0 = all), read from the end of the file."""
    # O_NONBLOCK: opening a named pipe would wait for a writer
    with open(os.open(path, os.O_RDONLY | os.O_NONBLOCK), "rb") as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode):
            return []
        size = min(info.st_size, MAX_BYTES, count * _LINE_BYTES if count else MAX_BYTES)
        start = info.st_size - size
        f.seek(start)
        lines = f.read(size).decode("utf-8", "replace").split("\n")
    if start:
        lines = lines[1:]  # cut off at the front
    lines = [line for line in lines if line.strip()]
    return lines[-count:] if count else lines


def _cpu_rows(paths, points):
    rows = []
    for path in paths:
        for line in last_lines(path, points):
            try:
                row = json.loads(line)
            except ValueError:  # the line being written
                continue
            if isinstance(row, dict) and isinstance(row.get("timestamp"), (int, float)):
                rows.append(row)
    if len(paths) > 1:
        rows.sort(key=lambda row: row["timestamp"])
    return rows


def _accelerator_rows(paths, points):
    """time, card, utilization, memory used, memory total -> one row per time with <card> and <card>_mem (%)."""
    rows = {}
    for path in paths:
        for line in last_lines(path, points * _CARDS):
            record = [field.strip() for field in line.split(",")]
            try:
                time = int(datetime.strptime(record[0].split(".")[0], "%Y/%m/%d %H:%M:%S").timestamp())
                card, utilization = record[1], float(record[2])
            except (ValueError, IndexError):  # the line being written, "[N/A]"
                continue
            if card.isdigit():  # old file: the type of card is in its name
                card = os.path.basename(path).split("_", 1)[0] + card
            row = rows.setdefault(time, {"timestamp": time})
            row[card] = utilization
            try:
                used, total = float(record[3]), float(record[4])
                if total > 0:
                    row[card + "_mem"] = round(100 * used / total, 1)
            except (ValueError, IndexError):  # files without memory columns, "[N/A]"
                pass
    return [rows[time] for time in sorted(rows)]


def read_samples(job_dir, kind, run_id, node, points=DEFAULT_POINTS):
    """The last `points` samples (0 = all), oldest first; [] when there is no data (yet)."""
    paths = monitor_files(job_dir, kind, run_id, node)
    rows = (_cpu_rows if kind == "cpu" else _accelerator_rows)(paths, points)
    return rows[-points:] if points else rows


_CPU = re.compile(r'"cpu": *([0-9]+(?:\.[0-9]*)?)')
_CPU_OVER = 105  # not 100: a fully busy job can show 101-102 %, see retrievers/drona_cpu_chart_over.sh


def cpu_over(job_dir, run_id, node):
    """True when any CPU sample of this node is above 105 % of the job's CPUs on it."""
    for path in monitor_files(job_dir, "cpu", run_id, node):
        for line in last_lines(path, 0):
            found = _CPU.search(line)
            if found and float(found.group(1)) > _CPU_OVER:
                return True
    return False
