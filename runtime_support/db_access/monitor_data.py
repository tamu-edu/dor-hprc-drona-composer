"""Reads the CPU, accelerator and storage monitoring files of a job, for builtin:monitor_data,
builtin:cpu_over and builtin:storage_issues.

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
KINDS = {"cpu": ("jsonl", ("cpu_util",)), "accelerator": ("csv", ("pvc_util", "gpu_util")), "storage": ("jsonl", ())}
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
    rows = (_accelerator_rows if kind == "accelerator" else _cpu_rows)(paths, points)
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


# Storage monitor (job_helpers/drona_start_storage_monitor): problem periods for builtin:storage_issues
_PROBLEMS = {"slow": (1, "Slow"), "failed": (2, "Check failed"), "hung": (3, "Not answering")}
_MAX_PERIODS = 20


def _clock(ts, with_date):
    return datetime.fromtimestamp(ts).strftime("%b %d %H:%M" if with_date else "%H:%M")


def _length(seconds):
    minutes = round(seconds / 60)
    if minutes < 1:
        return "under 1 min"
    if minutes < 120:
        return f"{minutes} min"
    return f"{minutes / 60:.1f} h"


def _ms(ms):
    if ms < 1000:
        return f"{ms} ms"
    return f"{ms / 1000:.1f} s" if ms < 120000 else f"{ms / 60000:.1f} min"


def _storage_nodes(job_dir, run_id):
    """The nodes with a storage file of this run, or of the tasks of this job array."""
    if not _NAME.fullmatch(run_id):
        return []
    prefix = f"storage_{run_id}_"
    pattern = os.path.join(glob.escape(os.path.join(job_dir.rstrip(), "drona_monitoring")), prefix + "*.jsonl")
    names = [os.path.basename(path)[len(prefix):-len(".jsonl")] for path in glob.glob(pattern)]
    return sorted({re.sub(r"^[0-9]+_", "", name) for name in names})


def _problem_periods(by_node):
    """Runs of samples of one node that are not ok; the same filesystem at the same time on several nodes is one."""
    periods = []
    for name, samples in by_node.items():
        current = None
        for r in samples:
            status = r.get("status")
            if status not in _PROBLEMS:
                current = None
                continue
            if current is None:
                current = {"nodes": {name}, "start": r["timestamp"], "status": status,
                           "ms": -1, "fs": "", "details": {}}
                periods.append(current)
            current["end"] = r["timestamp"]
            if _PROBLEMS[status][0] > _PROBLEMS[current["status"]][0]:
                current["status"] = status
            if _worst_ms(r) >= current["ms"]:
                current["ms"], current["fs"] = _worst_ms(r), r.get("worst_fs", "")
            for text in filter(None, str(r.get("detail", ""))[:200].split("; ")):
                _add_detail(current["details"], text, _worst_ms(r))
    merged = []
    for p in sorted(periods, key=lambda p: p["start"]):
        # 60 s: the nodes don't check at exactly the same moment
        same = next((m for m in merged if m["fs"] == p["fs"] and p["start"] <= m["end"] + 60
                     and not m["nodes"] & p["nodes"]), None)
        if same is None:
            merged.append(p)
            continue
        same["nodes"] |= p["nodes"]
        same["end"] = max(same["end"], p["end"])
        same["ms"] = max(same["ms"], p["ms"])
        same["status"] = max(same["status"], p["status"], key=lambda s: _PROBLEMS[s][0])
        for ms, text in p["details"].values():
            _add_detail(same["details"], text, ms)
    return merged


def _add_detail(details, text, ms):
    """One text per kind of problem: those that differ only in the time are one, with the longest time."""
    kind = re.sub(r"[0-9.]+ s$", "", text)
    if kind not in details or ms > details[kind][0]:
        details[kind] = (ms, text)


def _worst_ms(row):
    ms = row.get("worst_ms")
    return ms if isinstance(ms, int) else 0


def storage_issues(job_dir, run_id, node=""):
    """
    {"state": "nodata" | "ok" | "issues" (and true for that one of "nodata", "ok", "issues"), "one",
     "last": {status, label, at}: the worst of the nodes' last samples, "checks", "since", "until",
     "slowest": "59 ms (/home)", "count", "periods": [{when, length, node, status, label, worst, detail}],
     "more", "nodes": the number of nodes when there are several, else 0}
    All nodes of the run when node is "".
    """
    nodes = [node] if node else _storage_nodes(job_dir, run_id)
    by_node = {n: _cpu_rows(monitor_files(job_dir, "storage", run_id, n), 0) for n in nodes}
    by_node = {n: rows for n, rows in by_node.items() if rows}
    rows = [r for n in by_node for r in by_node[n]]
    if not rows:
        return {"state": "nodata", "nodata": True}
    first = min(r["timestamp"] for r in rows)
    until = max(r["timestamp"] for r in rows)
    with_date = datetime.fromtimestamp(first).date() != datetime.fromtimestamp(until).date()
    # 660 s: the longest interval; an array task that ended long ago says nothing about now
    recent = [r[-1].get("status") for r in by_node.values() if r[-1]["timestamp"] >= until - 660]
    last = max(recent, key=lambda s: _PROBLEMS[s][0] if s in _PROBLEMS else 0)
    slowest = max(rows, key=_worst_ms)
    periods = _problem_periods(by_node)

    def view(p):
        when = _clock(p["start"], with_date)
        if p["end"] > p["start"]:
            when += "\u2013" + _clock(p["end"], with_date)
        worst = (f"no answer for {_ms(p['ms'])}" if p["status"] == "hung" else _ms(p["ms"])) if p["ms"] > 0 else ""
        return {"when": when, "length": _length(p["end"] - p["start"]),
                "node": min(p["nodes"]) if len(p["nodes"]) == 1 else f"{len(p['nodes'])} nodes",
                "status": p["status"], "label": _PROBLEMS[p["status"]][1],
                "worst": f"{worst} on {p['fs']}" if worst and p["fs"] else worst,
                "detail": " \u00b7 ".join(text for _, text in list(p["details"].values())[:4])}

    return {"state": "issues" if periods else "ok", "issues": bool(periods), "ok": not periods,
            "one": len(periods) == 1,
            "last": {"status": last if last in _PROBLEMS else "ok",
                     "label": _PROBLEMS[last][1] if last in _PROBLEMS else "OK", "at": _clock(until, with_date)},
            "checks": len(rows), "since": _clock(first, with_date), "until": _clock(until, with_date),
            "slowest": f"{_ms(_worst_ms(slowest))} ({slowest.get('worst_fs', '')})",
            "count": len(periods), "periods": [view(p) for p in periods[-_MAX_PERIODS:]],
            "more": max(0, len(periods) - _MAX_PERIODS), "nodes": len(by_node) if len(by_node) > 1 else 0}
