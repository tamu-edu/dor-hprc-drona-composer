#!/usr/bin/env python3
"""
Tier 0 declarative built-in retrievers.

These are fixed-shape functions run in-process (no subprocess spawn, no
retriever-authored code): the schema author only supplies bounded, validated
parameters. Contrast with Tier 1 (trusted runtime_support/ Python retrievers,
in-process but still real code) and Tier 2 (arbitrary environment-authored
scripts, full fork-per-call isolation).

Currently implemented:
  db_lookup  - fixed-shape SQLite lookup against the job_history table
               (see drona_db_retriever.py for the schema).
  db_options - list of {value, label} select options built from the
               job_history records of one environment, using value/label
               templates.
  db_job_options - {value, label} options, one per Slurm job of a workflow
               (runtime_meta.jobinfo), for dynamicSelect / dynamicRadioGroup.
  monitor_data - samples of the CPU, accelerator or storage monitor of a job, for charts.
  cpu_over   - whether a job used more CPU than it was allocated (CPU monitor).
  storage_issues - the periods when a job's storage was slow or did not answer (storage monitor).
"""

import json
import os
import re
import sys
import threading
from typing import Any, Dict, List, Optional, Tuple

from . import monitor_data as _monitor
from .drona_db_retriever import get_record, list_all_records, list_records_by_env

# runtime_support/ holds drona_scheduler.py (this file is runtime_support/db_access/).
_RUNTIME_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _RUNTIME_DIR not in sys.path:
    sys.path.append(_RUNTIME_DIR)
import drona_scheduler  # noqa: E402


class BuiltinRetrieverError(ValueError):
    """Invalid/out-of-bounds params. Callers turn this into a 400, not a 500."""


class BuiltinRetrieverTimeout(Exception):
    """Storage does not answer. Callers turn this into a 504, like a script that runs too long."""


_ALLOWED_FIELDS = {
    "drona_id", "name", "environment", "location",
    "runtime_meta", "start_time", "status", "env_params",
}
_JSON_FIELDS = {"runtime_meta", "env_params"}
_MAX_KEY_DEPTH = 10


def _walk(current: Any, segments: List[str]) -> Any:
    if not segments:
        return current
    segment, rest = segments[0], segments[1:]

    if segment == "*":
        # Pluck the rest of the path across every item, e.g. "jobinfo.*.id"
        # over a list of {"id": ..., "status": ...} dicts.
        if not isinstance(current, list):
            return None
        return [_walk(item, rest) for item in current]

    if isinstance(current, dict):
        if segment not in current:
            return None
        return _walk(current[segment], rest)
    elif isinstance(current, list):
        if not segment.lstrip("-").isdigit():
            raise BuiltinRetrieverError(f"invalid list index segment: {segment!r}")
        idx = int(segment)
        if idx < 0 or idx >= len(current):
            return None
        return _walk(current[idx], rest)
    else:
        return None


def _extract_key(value: Any, key_path: Optional[str]) -> Any:
    """Bounded dotted-path traversal into already-parsed JSON (dict/list
    indexing, plus a "*" wildcard segment to pluck a field across every item
    in a list - no eval, no arbitrary code). Missing keys/indices return None
    rather than raising, so a stale/shape-changed record degrades quietly."""
    if not key_path:
        return value

    segments = key_path.split(".")
    if len(segments) > _MAX_KEY_DEPTH:
        raise BuiltinRetrieverError(f"key path exceeds max depth of {_MAX_KEY_DEPTH}")

    return _walk(value, segments)


def _field_value(record: Dict[str, Any], field: str, key: Optional[str]) -> Any:
    value = record.get(field)
    if field not in _JSON_FIELDS:
        return value

    # env_params comes back already parsed by drona_db_retriever; runtime_meta
    # does not, so normalize both to a Python object before traversal.
    if isinstance(value, str):
        try:
            value = json.loads(value) if value else None
        except json.JSONDecodeError:
            value = None
    return _extract_key(value, key)


def db_lookup(params: Dict[str, Any]) -> Any:
    """
    Fixed-shape lookup against job_history. Two mutually exclusive modes:

      id=<drona_id>            -> single record, returns one field's value
      environment=<env name>   -> list of records for that environment,
                                   returns a list of that field's value

    Params:
      id (str)             - drona_id for single-record mode.
      environment (str)    - environment name for list mode.
      field (str)          - required. Column to return; must be one of
                              _ALLOWED_FIELDS (never interpolated into SQL -
                              it only selects which already-fetched dict key
                              to read).
      key (str, optional)  - dotted path (e.g. "jobinfo.0.id"), optionally
                              with a "*" wildcard segment to pluck a field
                              across a list (e.g. "jobinfo.*.id" over
                              multiple array-task/sub-jobs). Only valid when
                              field is runtime_meta or env_params.
      join (str, optional) - if the extracted value is a list (typically
                              from a "*" key), join it into a single string
                              with this separator (e.g. " "), matching the
                              plain-text output legacy scripts produced for
                              env-var consumers. Ignored for a non-list value.
      limit (int, optional) - list mode only.

    Returns None (id mode) / [] (environment mode) for a record that doesn't
    exist or a key path that doesn't resolve, rather than raising - only
    malformed *parameters* are errors, not empty *data*. `join` turns that
    None-for-a-list case into "" instead, since it's meant to feed a
    plain-text env var, not be tested for null.
    """
    drona_id = params.get("id")
    environment = params.get("environment")
    field = params.get("field")
    key = params.get("key")
    join = params.get("join")
    limit = params.get("limit")

    if not field:
        raise BuiltinRetrieverError("'field' is required")
    if field not in _ALLOWED_FIELDS:
        raise BuiltinRetrieverError(
            f"unknown field {field!r}; must be one of {sorted(_ALLOWED_FIELDS)}"
        )
    if key and field not in _JSON_FIELDS:
        raise BuiltinRetrieverError(
            f"'key' is only valid with field in {sorted(_JSON_FIELDS)}"
        )
    if join is not None and not key:
        raise BuiltinRetrieverError("'join' requires 'key' (it joins a plucked list)")
    if "id" in params and not drona_id and not environment:
        # id mode with an unresolved reference (e.g. $drona_create_manage_allworkflows before a
        # workflow is picked in manage mode): empty data, not malformed params.
        return "" if join is not None else None
    if bool(drona_id) == bool(environment):
        raise BuiltinRetrieverError("exactly one of 'id' or 'environment' is required")

    def resolve(record: Optional[Dict[str, Any]]) -> Any:
        if record is None:
            return "" if join is not None else None
        value = _field_value(record, field, key)
        if join is not None:
            if isinstance(value, list):
                return join.join(str(v) for v in value if v is not None)
            return "" if value is None else str(value)
        return value

    if drona_id:
        return resolve(get_record(drona_id))

    limit_int = None
    if limit is not None:
        try:
            limit_int = int(limit)
        except (TypeError, ValueError):
            raise BuiltinRetrieverError(f"'limit' must be an integer, got {limit!r}")

    records: List[Dict[str, Any]] = list_records_by_env(environment, limit=limit_int)
    return [resolve(r) for r in records]


# ---------------------------------------------------------------------------
# db_options
# ---------------------------------------------------------------------------

# environment param value that selects the records of every environment
ALL_ENVIRONMENTS = "*"

DEFAULT_OPTION_VALUE = "{drona_id}"
DEFAULT_OPTION_LABEL = "{name} (drona_id: {drona_id}) submitted on {start_time:10}"

# A template is literal text plus {placeholders}. {{ and }} are literal braces.
_TEMPLATE_TOKEN = re.compile(r"\{\{|\}\}|\{([^{}]*)\}|([{}])")
_PLACEHOLDER = re.compile(r"^([a-z_]+)((?:\.[A-Za-z0-9_*-]+)*)(?::(\d+))?$")
_MAX_TEMPLATE_LEN = 500
_MAX_BOUND_LEN = 64


def _parse_template(template: str, name: str) -> List[Tuple[str, Any]]:
    """
    Split a template into ("text", str) and ("field", (field, key, width)) parts
    and validate every placeholder up front, so a bad template is a 400 even
    when there are no records to render. Deliberately not str.format: format
    strings can reach attributes ({0.__class__}), these can only name an
    allowed column, an optional dotted key into a JSON column, and an optional
    ":N" to keep the first N characters.
    """
    if not isinstance(template, str) or not template:
        raise BuiltinRetrieverError(f"{name!r} must be a non-empty template string")
    if len(template) > _MAX_TEMPLATE_LEN:
        raise BuiltinRetrieverError(f"{name!r} is longer than {_MAX_TEMPLATE_LEN} characters")

    parts: List[Tuple[str, Any]] = []
    pos = 0
    for m in _TEMPLATE_TOKEN.finditer(template):
        if m.start() > pos:
            parts.append(("text", template[pos:m.start()]))
        pos = m.end()
        token = m.group(0)
        if token == "{{":
            parts.append(("text", "{"))
        elif token == "}}":
            parts.append(("text", "}"))
        elif m.group(2):
            raise BuiltinRetrieverError(
                f"{name!r} has an unmatched {m.group(2)!r}; use {{{{ or }}}} for a literal brace"
            )
        else:
            spec = _PLACEHOLDER.match(m.group(1))
            if not spec:
                raise BuiltinRetrieverError(f"{name!r} has an invalid placeholder {token!r}")
            field, key, width = spec.group(1), spec.group(2)[1:], spec.group(3)
            if field not in _ALLOWED_FIELDS:
                raise BuiltinRetrieverError(
                    f"{name!r} uses unknown field {field!r}; must be one of {sorted(_ALLOWED_FIELDS)}"
                )
            if key and field not in _JSON_FIELDS:
                raise BuiltinRetrieverError(
                    f"{name!r}: a key path is only valid with {sorted(_JSON_FIELDS)}, got {token!r}"
                )
            if key and len(key.split(".")) > _MAX_KEY_DEPTH:
                raise BuiltinRetrieverError(f"{name!r}: key path exceeds max depth of {_MAX_KEY_DEPTH}")
            parts.append(("field", (field, key or None, int(width) if width else None)))
    if pos < len(template):
        parts.append(("text", template[pos:]))
    return parts


def _to_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        return ",".join(_to_text(v) for v in value)
    if isinstance(value, dict):
        return json.dumps(value, sort_keys=True)
    return str(value)


def _render(parts: List[Tuple[str, Any]], record: Dict[str, Any]) -> str:
    out = []
    for kind, data in parts:
        if kind == "text":
            out.append(data)
            continue
        field, key, width = data
        text = _to_text(_field_value(record, field, key))
        out.append(text[:width] if width is not None else text)
    return "".join(out)


def _bound(params: Dict[str, Any], name: str) -> Optional[str]:
    value = params.get(name)
    if value is None or value == "":
        return None
    value = str(value)
    if len(value) > _MAX_BOUND_LEN:
        raise BuiltinRetrieverError(f"{name!r} is longer than {_MAX_BOUND_LEN} characters")
    return value


def db_options(params: Dict[str, Any]) -> List[Dict[str, str]]:
    """
    Select options built from the job_history records of one environment,
    newest first. Returns a list of {"value": ..., "label": ...} (the shape
    dynamicSelect and friends expect), or the table form when `columns` is set; [] when the environment has no records.

    Params:
      environment (str, optional) - defaults to DRONA_ENV_NAME, which the
                                     frontend sends with every retriever call.
                                     "*" selects the records of all environments.
      value (str, optional)  - template for each option's value.
                                Default "{drona_id}".
      label (str, optional)  - template for each option's label. Default
                                "{name} (drona_id: {drona_id}) submitted on
                                {start_time:10}".
      limit (int, optional)  - keep only the newest N records.
      columns (object, optional) - ordered {header: template}; any number of
                             columns. Changes the result to
                             {"columns": [headers], "rows": [{value, label:
                             [cell, ...]}]} for dynamicTable, e.g.
                             {"Name": "{name}", "Date": "{start_time:10}"}.
      start_time_after / start_time_before (str, optional)
                             - only records with start_time >= after / < before
                                (compared as strings, e.g. "2026-09-01").

    Templates are literal text with {placeholders}: {field} for one of the
    columns db_lookup allows (drona_id, name, environment, location,
    runtime_meta, start_time, status, env_params), {field:N} to keep its first N
    characters (e.g. {start_time:10} is the date), and for the two JSON columns
    a dotted key path such as {runtime_meta.jobinfo.0.id}. A missing value
    renders as "". Use {{ and }} for literal braces. A record whose rendered
    value is empty is skipped. Invalid templates or parameters are errors;
    empty data is not.
    """
    environment = params.get("environment") or params.get("DRONA_ENV_NAME")
    if not environment:
        raise BuiltinRetrieverError("'environment' is required (or DRONA_ENV_NAME must be set)")
    all_environments = environment == ALL_ENVIRONMENTS

    value_parts = _parse_template(params.get("value") or DEFAULT_OPTION_VALUE, "value")
    label_parts = _parse_template(params.get("label") or DEFAULT_OPTION_LABEL, "label")

    limit = params.get("limit")
    limit_int = None
    if limit is not None and limit != "":
        try:
            limit_int = int(limit)
        except (TypeError, ValueError):
            raise BuiltinRetrieverError(f"'limit' must be an integer, got {limit!r}")
        if limit_int < 1:
            raise BuiltinRetrieverError(f"'limit' must be at least 1, got {limit_int}")

    # Table columns (for dynamicTable): "columns" is an ordered {header: template}
    # object. Any number of columns; the headers come from the keys.
    columns = params.get("columns")
    column_defs = []
    if columns not in (None, ""):
        if not isinstance(columns, dict) or not columns:
            raise BuiltinRetrieverError("'columns' must be a non-empty object of {header: template}")
        for i, (header, tpl) in enumerate(columns.items()):
            column_defs.append((str(header), _parse_template(tpl, f"columns[{header}]")))

    query = dict(
        limit=limit_int,
        start_time_after=_bound(params, "start_time_after"),
        start_time_before=_bound(params, "start_time_before"),
        # the saved form values are large: only read them when a template shows them
        with_env_params=any(kind == "field" and data[0] == "env_params"
                            for parts in (value_parts, label_parts, *(p for _, p in column_defs))
                            for kind, data in parts),
    )
    if all_environments:
        records = list_all_records(**query)
    else:
        records = list_records_by_env(str(environment), **query)

    options = []
    for record in records:
        value = _render(value_parts, record)
        if value:
            if column_defs:
                # table form: label is the list of cell values, one per column
                options.append({"value": value, "label": [_render(parts, record) for _, parts in column_defs]})
            else:
                options.append({"value": value, "label": _render(label_parts, record)})
    if column_defs:
        return {"columns": [header for header, _ in column_defs], "rows": options}
    return options


def _job_states(ids: List[str]) -> Dict[str, Dict[str, str]]:
    """{job id: {"state", "elapsed", "nodes"}} from the configured scheduler (schedulers/<name>/scheduler.py)."""
    return drona_scheduler.current().job_states(ids)


def db_job_options(params: Dict[str, Any]) -> List[Dict[str, str]]:
    """
    Select options for the Slurm jobs of one workflow: one {"value": "<job id>",
    "label": "Job <job id>"} per entry of runtime_meta.jobinfo, in submission order.
    An entry with a "label" (e.g. {"id": 111, "label": "MSA (CPU)"}, written by
    drona_wf_driver_sbatch from a "#DRONA label:" line in the job file) gets
    "<label> \u00b7 Job <job id>".

    Params:
      id (str)    - drona_id of the workflow. An empty/unresolved id (e.g. before a
                    workflow is picked in manage mode) or a workflow without jobs
                    returns [].
      state (str) - "true" adds "state" (Slurm state, lowercase) and "detail"
                    ("2 nodes · 01:23:45") to each option, looked up via the scheduler (drona_scheduler).
                    Off by default; options for jobs Slurm does not report stay plain.
    """
    if "id" not in params:
        raise BuiltinRetrieverError("'id' is required")
    drona_id = params.get("id")
    if not drona_id:
        return []
    record = get_record(drona_id)
    jobinfo = _field_value(record, "runtime_meta", "jobinfo") if record else None
    if not isinstance(jobinfo, list):
        return []
    jobs = [job for job in jobinfo if isinstance(job, dict) and job.get("id") is not None]
    ids = [str(job["id"]) for job in jobs]
    states = _job_states(ids) if ids and str(params.get("state", "")).lower() == "true" else {}
    options = []
    for job, job_id in zip(jobs, ids):
        stage = str(job.get("label") or "").strip()
        label = f"{stage} \u00b7 Job {job_id}" if stage else f"Job {job_id}"
        option = {"value": job_id, "label": label}
        info = states.get(job_id)
        if info and info["state"]:
            option["state"] = info["state"].lower()
            nodes = info["nodes"]
            noun = "node" if nodes == "1" else "nodes"
            option["detail"] = " \u00b7 ".join(
                part for part in (f"{nodes} {noun}" if nodes else "", info["elapsed"]) if part
            )
        options.append(option)
    return options


_READ_SECONDS = 5
_stuck_read: Optional[threading.Thread] = None


def _read_with_timeout(function, *args) -> Any:
    """
    function(*args), but give up after _READ_SECONDS. A read on storage that hangs can't be
    interrupted and would hold the web worker, so it runs in a thread that is left behind.
    While one is stuck no other is started: later calls fail at once.
    """
    global _stuck_read
    message = f"the storage of the workflow directory did not answer within {_READ_SECONDS} seconds"
    if _stuck_read is not None and _stuck_read.is_alive():
        raise BuiltinRetrieverTimeout(message)
    _stuck_read = None
    outcome: Dict[str, Any] = {}

    def target():
        try:
            outcome["result"] = function(*args)
        except Exception as e:  # raised again in the request
            outcome["error"] = e

    thread = threading.Thread(target=target, daemon=True)
    thread.start()
    thread.join(_READ_SECONDS)
    if thread.is_alive():
        _stuck_read = thread
        raise BuiltinRetrieverTimeout(message)
    if "error" in outcome:
        raise outcome["error"]
    return outcome["result"]


def monitor_data(params: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Samples of one job on one node for the chart element, oldest first:
      cpu          the monitor's own lines: {"timestamp", "cpu", "memory", ...}
      accelerator  {"timestamp", "gpu0": <utilization %>, "gpu0_mem": <memory %>, ...}
      storage      the storage monitor's own lines: {"timestamp", "status", "worst_ms", "worst_fs", ...}
    [] when there is no data (yet).

    Params:
      KIND       - "cpu", "accelerator" or "storage"
      JOB_DIR    - the workflow directory ($drona_job_dir)
      RUN_ID     - the job ($drona_job_scope)
      NODE       - the node ($drona_node_scope)
      MAX_POINTS - the last N samples (default 120), 0 for all
    """
    kind = params.get("KIND")
    if kind not in _monitor.KINDS:
        raise BuiltinRetrieverError("'KIND' must be one of: " + ", ".join(sorted(_monitor.KINDS)))
    job_dir, run_id, node = (str(params.get(name) or "") for name in ("JOB_DIR", "RUN_ID", "NODE"))
    if not (job_dir.strip() and run_id and node):
        return []
    points = str(params.get("MAX_POINTS", "")).strip()
    points = int(points) if re.fullmatch(r"[0-9]{1,9}", points) else _monitor.DEFAULT_POINTS
    return _read_with_timeout(_monitor.read_samples, job_dir, kind, run_id, node, points)


def cpu_over(params: Dict[str, Any]) -> str:
    """
    "OVER" when a sample of the CPU monitor is above 105 % of the job's CPUs on that node (it uses more
    cores than allocated, or the CPU count is wrong), else "OK".

    Params: JOB_DIR, RUN_ID, NODE as for monitor_data.
    """
    job_dir, run_id, node = (str(params.get(name) or "") for name in ("JOB_DIR", "RUN_ID", "NODE"))
    if not (job_dir.strip() and run_id and node):
        return "OK"
    return "OVER" if _read_with_timeout(_monitor.cpu_over, job_dir, run_id, node) else "OK"


def storage_issues(params: Dict[str, Any]) -> Dict[str, Any]:
    """
    The periods when the job's storage was slow or did not answer, from the storage monitor
    (job_helpers/drona_start_storage_monitor), for a staticText with format "json" and
    template storage-issues-template.html. See monitor_data.storage_issues for the fields.

    Params:
      JOB_DIR - the workflow directory ($drona_job_dir)
      RUN_ID  - the job ($drona_job_scope)
      NODE    - one node ($drona_node_scope); empty or left out: all nodes of the job
    """
    job_dir, run_id, node = (str(params.get(name) or "") for name in ("JOB_DIR", "RUN_ID", "NODE"))
    if not (job_dir.strip() and run_id):
        return {"state": "nodata", "nodata": True}
    return _read_with_timeout(_monitor.storage_issues, job_dir, run_id, node)


BUILTIN_REGISTRY = {
    "db_lookup": db_lookup,
    "db_options": db_options,
    "db_job_options": db_job_options,
    "monitor_data": monitor_data,
    "cpu_over": cpu_over,
    "storage_issues": storage_issues,
}
