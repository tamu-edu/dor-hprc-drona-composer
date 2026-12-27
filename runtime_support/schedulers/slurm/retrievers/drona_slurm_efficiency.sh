#!/bin/bash
# Job efficiency from Slurm accounting: one sacct call for all jobs (no seff).
#
# Params:
#   JOBIDS - job IDs (space- or comma-separated)
#   VIEW   - "detailed" (default): the table from slurm-seff-template.html
#            "compact": one line per job with CPU and memory efficiency plus the
#            absolute numbers (core-time, memory used of requested), and for a
#            successful job a "Next run" line when much less was used than requested
#   JOB_DIR - optional, compact view only: the run directory. When the job wrote CPU monitoring
#            samples (drona_monitoring/cpu_<job ID>_<node>.jsonl, before 2026-12 cpu_util_node_<node>.jsonl),
#            their average is compared with the CPU efficiency below; a gap of more than
#            10 points (or a CPU count that differs from the job's) adds a note that the
#            chart may be wrong. Samples without a job ID (written before 2026-12) are skipped.
#
# The numbers are the ones seff reports, from the same accounting data:
#   CPU efficiency    = TotalCPU of the job's steps / (Elapsed x AllocCPUS)
#   Memory efficiency = largest MaxRSS of any step / memory allocated to the job
# Memory needs job accounting (jobacct_gather) on the cluster, as seff does.
# Some clusters record memory but no CPU time (TotalCPU 0 for every step). A step that used 1 GiB or more
# with TotalCPU 0 means that: CPU efficiency is then "not recorded", without CPU advice or chart note.

: "${HTML_TEMPLATE:=$DRONA_RUNTIME_DIR/schedulers/slurm/templates/slurm-seff-template.html}"
export HTML_TEMPLATE VIEW="${VIEW:-detailed}" JOBIDS="${JOBIDS:-}" JOB_DIR="${JOB_DIR:-}"

IDS=$(tr ', ' '\n\n' <<< "$JOBIDS" | grep -E '^[0-9]+(_[0-9]+)?$' | paste -sd, -)
if [[ -n "$IDS" ]]; then
    SACCT_OUT=$(sacct -j "$IDS" -n -P \
        -o JobID,State,ExitCode,ElapsedRaw,TotalCPU,AllocCPUS,NNodes,ReqMem,AllocTRES,MaxRSS,Timelimit 2>/dev/null)
else
    SACCT_OUT=""
fi
export SACCT_OUT

exec python3 - <<'PY'
import glob, html, json, math, os, re

FIELDS = ["JobID", "State", "ExitCode", "ElapsedRaw", "TotalCPU", "AllocCPUS", "NNodes",
          "ReqMem", "AllocTRES", "MaxRSS", "Timelimit"]
UNITS = {"K": 1024, "M": 1024 ** 2, "G": 1024 ** 3, "T": 1024 ** 4, "P": 1024 ** 5}


def secs(t):
    """Slurm time ([D-]HH:MM:SS, MM:SS[.mmm]) -> seconds; 0 if not a time."""
    t = (t or "").strip()
    if not t or not t[0].isdigit():
        return 0
    days = 0
    if "-" in t:
        d, t = t.split("-", 1)
        days = int(d)
    total = 0.0
    for part in t.split(":"):
        total = total * 60 + float(part)
    return days * 86400 + total


def size_bytes(v, default_unit="K"):
    """'123456K', '1.5G', '4000M', '4Gn' -> bytes; 0 if empty."""
    m = re.match(r"^([0-9.]+)([KMGTP]?)", (v or "").strip())
    if not m:
        return 0
    return float(m.group(1)) * UNITS.get(m.group(2) or default_unit, 1)


def alloc_mem(rec):
    """Memory allocated to the job in bytes: AllocTRES mem= (total), else ReqMem."""
    m = re.search(r"(?:^|,)mem=([0-9.]+[KMGTP]?)", rec.get("AllocTRES") or "")
    if m:
        return size_bytes(m.group(1), "M")
    req = rec.get("ReqMem") or ""
    b = size_bytes(req, "M")
    # old Slurm: "4000Mc" per CPU, "4Gn" per node
    if req.endswith("c"):
        b *= int(rec.get("AllocCPUS") or 1)
    elif req.endswith("n"):
        b *= int(rec.get("NNodes") or 1)
    return b


def fmt_hms(s):
    s = int(round(s))
    d, s = divmod(s, 86400)
    h, s = divmod(s, 3600)
    m, s = divmod(s, 60)
    return ("%d-%02d:%02d:%02d" % (d, h, m, s)) if d else ("%02d:%02d:%02d" % (h, m, s))


def fmt_gb(b):
    gb = b / 1024 ** 3
    return ("%.2f GB" % gb) if gb >= 1 else ("%.2f MB" % (b / 1024 ** 2))


def fmt_limit(s):
    d, s = divmod(int(s), 86400)
    h, s = divmod(s, 3600)
    m = s // 60
    return ("%d-%02d:%02d:00" % (d, h, m)) if d else ("%02d:%02d:00" % (h, m))


# ------------------------------------------------------------------ read sacct
jobs, order = {}, []
for line in (os.environ.get("SACCT_OUT") or "").splitlines():
    parts = line.split("|")
    if len(parts) < len(FIELDS):
        continue
    rec = dict(zip(FIELDS, parts))
    base, _, step = rec["JobID"].partition(".")
    if not step:
        if base not in jobs:
            order.append(base)
        jobs.setdefault(base, {"steps": []})["job"] = rec
    else:
        jobs.setdefault(base, {"steps": []})["steps"].append(rec)


def efficiency(entry):
    job = entry.get("job")
    if not job:
        return None
    steps = [s for s in entry["steps"] if not s["JobID"].endswith(".extern")]
    elapsed = float(job.get("ElapsedRaw") or 0)
    cpus = int(job.get("AllocCPUS") or 0)
    nodes = int(job.get("NNodes") or 1)
    cpu_used = sum(secs(s.get("TotalCPU")) for s in steps) if steps else secs(job.get("TotalCPU"))
    core_wall = elapsed * cpus
    mem_used = max([size_bytes(s.get("MaxRSS")) for s in steps] or [0])
    # Filling 1 GiB takes CPU time: TotalCPU 0 there means the cluster does not record it
    cpu_unrecorded = any(size_bytes(s.get("MaxRSS")) >= 1024 ** 3 and not secs(s.get("TotalCPU")) for s in steps)
    mem_req = alloc_mem(job)
    state = (job.get("State") or "").split()[0]
    return {
        "state": state, "exit": job.get("ExitCode") or "", "elapsed": elapsed, "cpus": cpus,
        "nodes": nodes, "cpu_used": cpu_used, "core_wall": core_wall,
        "cpu_eff": (100.0 * cpu_used / core_wall) if core_wall > 0 and not cpu_unrecorded else None,
        "cpu_unrecorded": cpu_unrecorded,
        "mem_used": mem_used, "mem_req": mem_req,
        "mem_eff": (100.0 * mem_used / mem_req) if mem_req > 0 and mem_used > 0 else None,
        "limit_txt": job.get("Timelimit") or "", "limit": secs(job.get("Timelimit")),
    }


def next_run(e):
    """Smaller requests for a successful job that used much less than it asked for:
    memory +25 % (single node only), CPUs +25 %, time +50 % rounded up to 15 min."""
    if e["state"] != "COMPLETED" or not e["exit"].startswith("0"):
        return ""
    out = []
    per_node = e["mem_req"] / max(e["nodes"], 1)
    if e["nodes"] == 1 and e["mem_used"] > 0 and per_node >= 2 * 1024 ** 3:
        m = int(e["mem_used"] / 1024 ** 3 * 1.25) + 1
        if m <= per_node / 1024 ** 3 / 2:
            out.append("memory <b>%dG</b> instead of %.0fG" % (m, per_node / 1024 ** 3))
    if e["cpus"] > 1 and e["cpu_eff"] and 0 < e["cpu_eff"] < 50:
        c = int(e["cpus"] * e["cpu_eff"] / 100 * 1.25) + 1
        if c <= e["cpus"] / 2:
            out.append("CPUs <b>%d</b> instead of %d" % (c, e["cpus"]))
    if e["limit"] >= 3600 and 0 < e["elapsed"] < e["limit"] / 2:
        t = max(900, int(math.ceil(e["elapsed"] * 1.5 / 900.0)) * 900)
        if t <= e["limit"] / 2:
            out.append("time <b>%s</b> instead of %s" % (fmt_limit(t), html.escape(e["limit_txt"])))
    return " · ".join(out)


def monitor_check(jid, e):
    """Note when the CPU chart disagrees with sacct for this job, else "".
    Chart average: mean of the samples' cpu (% of the job's CPUs on that node), all nodes.
    Skipped for jobs with under 6 samples, or samples covering under half the run time
    (setup before the monitor starts has little CPU use, so the two differ more then)."""
    job_dir = os.environ.get("JOB_DIR") or ""
    if not job_dir or e["cpu_eff"] is None or e["elapsed"] <= 0:
        return ""
    values, counted, spans = [], {}, []
    folder = os.path.join(glob.escape(job_dir), "drona_monitoring")
    for path in sorted(glob.glob(os.path.join(folder, f"cpu_{jid}_*.jsonl")) or glob.glob(os.path.join(folder, "cpu_util_node_*.jsonl"))):
        node = os.path.basename(path)[:-len(".jsonl")].rsplit("_", 1)[1]
        stamps = []
        try:
            with open(path) as f:
                for line in f:
                    try:
                        r = json.loads(line)
                    except ValueError:
                        continue
                    if str(r.get("job", "")) != jid or "cpu" not in r:
                        continue
                    values.append(float(r["cpu"]))
                    stamps.append(float(r.get("timestamp") or 0))
                    if r.get("ncpu"):
                        counted[node] = int(r["ncpu"])
        except OSError:
            continue
        if len(stamps) > 1:
            spans.append(max(stamps) - min(stamps))
    if len(values) < 6 or not spans or max(spans) < e["elapsed"] / 2:
        return ""
    avg = sum(values) / len(values)
    total = sum(counted.values())
    msgs = []
    if abs(avg - e["cpu_eff"]) > 10:
        msgs.append("the CPU chart averages <b>%.0f%%</b>, Slurm accounting says <b>%.0f%%</b>" % (avg, e["cpu_eff"]))
    if counted and total != e["cpus"]:
        msgs.append("the monitor counted <b>%d</b> CPUs, the job has <b>%d</b>" % (total, e["cpus"]))
    if not msgs:
        return ""
    return ("<div style=\"font-size:var(--drona-text-caption);color:#92400e;background:#fffbeb;"
            "border-left:3px solid #f59e0b;padding:3px 8px;margin:2px 0 4px;border-radius:0 6px 6px 0\">"
            "<b>CPU chart may be wrong:</b> %s. Trust the efficiency number above (from Slurm).</div>"
            % "; ".join(msgs))


def mini_bar(p):
    p = p or 0
    c = "#10b981" if p > 70 else "#f59e0b" if p > 30 else "#ef4444"
    w = max(0, min(100, p))
    return ("<span style=\"display:inline-block;width:60px;height:7px;background:#f1f5f9;border-radius:999px;"
            "vertical-align:middle;margin:0 6px\"><span style=\"display:block;height:100%%;width:%.0f%%;"
            "background:%s;border-radius:999px\"></span></span>" % (w, c))


# The requested jobs, in the order given
wanted = [j for j in re.split(r"[\s,]+", os.environ.get("JOBIDS") or "") if j]
results = [(j, efficiency(jobs[j])) for j in wanted if j in jobs]
results = [(j, e) for j, e in results if e]

if os.environ.get("VIEW") == "compact":
    sep = "<span style=\"color:#cbd5e1\"> &middot; </span>"
    lines = []
    for jid, e in results:
        line = "<div style=\"font-size:var(--drona-text-data);color:#1e293b;margin:2px 0\">"
        if len(results) > 1:
            line += ("<span style=\"font-family:var(--drona-font-mono);font-weight:var(--drona-weight-strong)\">#%s</span>%s"
                     % (html.escape(jid), sep))
        line += "<span style=\"color:#64748b\">Efficiency</span>" + sep
        if e["cpu_eff"] is not None:
            line += ("CPU <b>%.0f%%</b>%s<span style=\"color:#64748b\">%s of %s core-time</span>"
                     % (e["cpu_eff"], mini_bar(e["cpu_eff"]), fmt_hms(e["cpu_used"]), fmt_hms(e["core_wall"])))
        elif e["cpu_unrecorded"]:
            line += "CPU <span style=\"color:#64748b\">not recorded by Slurm on this cluster</span>"
        else:
            line += "CPU <span style=\"color:#64748b\">n/a</span>"
        line += sep
        if e["mem_eff"] is not None:
            line += ("Memory <b>%s</b> of %s <span style=\"color:#64748b\">(%.0f%%)</span>%s"
                     % (fmt_gb(e["mem_used"]), fmt_gb(e["mem_req"]), e["mem_eff"], mini_bar(e["mem_eff"])))
        else:
            line += "Memory <span style=\"color:#64748b\">n/a</span>"
        line += "</div>"
        line += monitor_check(jid, e)
        nxt = next_run(e)
        if nxt:
            line += ("<div style=\"font-size:var(--drona-text-caption);color:#1e3a8a;background:#eff6ff;"
                     "border-left:3px solid #3b82f6;padding:3px 8px;margin:2px 0 4px;border-radius:0 6px 6px 0\">"
                     "<b>Next run:</b> %s <span style=\"color:#64748b\">(this run's use plus margin; smaller requests "
                     "usually start sooner. Keep more margin if inputs grow, and check that the program's thread "
                     "count follows the CPU request.)</span></div>" % nxt)
        lines.append(line)
    print("".join(lines) or "<div style=\"font-size:var(--drona-text-caption);color:#64748b\">"
                            "No efficiency data for this job yet.</div>")
else:
    def color(p):
        p = p or 0
        return "eff-good" if p > 70 else "eff-warn" if p > 30 else "eff-poor"
    rows = ""
    for jid, e in results:
        cpu, mem = e["cpu_eff"] or 0, e["mem_eff"] or 0
        cpu_txt = "not recorded" if e["cpu_unrecorded"] else "%.2f%%" % cpu
        rows += ("<tr><td style='font-family:var(--drona-font-mono); font-weight:var(--drona-weight-strong);'>#%s</td>"
                 "<td><span class='label-text'>%s</span> <span class='val-text'>Utilization</span>"
                 "<div class='bar-bg'><div class='bar-fill %s' style='width: %.2f%%;'></div></div></td>"
                 "<td><span class='label-text'>%.2f%%</span> <span class='val-text'>Utilization</span>"
                 "<div class='bar-bg'><div class='bar-fill %s' style='width: %.2f%%;'></div></div></td></tr>"
                 % (html.escape(jid), cpu_txt, color(cpu), min(cpu, 100), mem, color(mem), min(mem, 100)))
    with open(os.environ["HTML_TEMPLATE"]) as f:
        print(f.read().replace("{{TABLE_ROWS}}", rows))
PY
