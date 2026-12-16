"""Downloads for the built-in staticText template "builtin:downloads".

The retriever prints data only, paths relative to the workflow's run directory (or absolute inside it):

    {"files":  [{"path": "results.zip", "label": "results.zip", "note": "...", "ready": true}],
     "folder": {"path": "output", "label": "output", "note": "..."},
     "empty": "Nothing to download yet.", "footnote": "..."}

enrich_downloads() checks every path on the server and adds what the template shows:
  files:  available (exists, is a regular file, readable, and "ready" is not false), size_h, mtime_h,
          url (GET /download, only when available). A path outside the run directory is dropped.
  folder: url to the file browser (config "file_app_url"); no file browser or no folder -> no folder.
GET /download repeats the same checks itself, because a URL can be edited by hand.

The logic below needs no Flask, so it can be tested on its own; only the route imports Flask.
"""
import os
import time
from urllib.parse import quote, urlencode

TEMPLATE = "builtin:downloads"


def _real(path):
    return os.path.realpath(path)


def resolve_in_dir(base, path):
    """Real path of `path` (relative to base, or absolute) if it stays inside base, else None.
    Symlinks are resolved first, so a link pointing outside base is refused."""
    if not base or not path or not isinstance(path, str):
        return None
    root = _real(base)
    full = _real(path if os.path.isabs(path) else os.path.join(root, path))
    if full == root or full.startswith(root + os.sep):
        return full
    return None


def downloadable(full):
    """A regular file the user can read (no directories, devices or FIFOs)."""
    return bool(full) and os.path.isfile(full) and os.access(full, os.R_OK)


def human_size(n):
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if n < 1000 or unit == "TB":
            return ("%d %s" % (n, unit)) if unit == "B" else ("%.1f %s" % (n, unit))
        n /= 1000.0


def enrich_downloads(data, run_dir, download_base, file_app_url=""):
    """Add availability, size, date and URLs to the retriever's JSON (see module docstring).
    download_base: URL of the download route, e.g. "/pun/sys/drona/jobs/composer/download"."""
    if not isinstance(data, dict):
        return data
    data = dict(data)
    files = []
    for entry in data.get("files") or []:
        if not isinstance(entry, dict) or not entry.get("path"):
            continue
        full = resolve_in_dir(run_dir, str(entry["path"]))
        if not full:
            continue  # outside the run directory: never shown
        item = {k: v for k, v in entry.items() if k not in ("url", "available", "size_h", "mtime_h")}
        item.setdefault("label", os.path.basename(full))
        item["available"] = downloadable(full) and entry.get("ready", True) is not False
        if item["available"]:
            st = os.stat(full)
            item["size_h"] = human_size(st.st_size)
            item["mtime_h"] = time.strftime("%Y-%m-%d %H:%M", time.localtime(st.st_mtime))
            item["url"] = "%s?%s" % (download_base, urlencode(
                {"workflow": data.get("_workflow", ""), "path": os.path.relpath(full, _real(run_dir))}))
        files.append(item)
    data["files"] = files

    folder = data.get("folder")
    data.pop("folder", None)
    if isinstance(folder, dict) and folder.get("path") and file_app_url:
        full = resolve_in_dir(run_dir, str(folder["path"]))
        if full and os.path.isdir(full):
            item = {k: v for k, v in folder.items() if k != "url"}
            item.setdefault("label", os.path.basename(full))
            item["url"] = file_app_url + quote(full)
            data["folder"] = item
    data.pop("_workflow", None)
    return data


def run_dir_of(workflow_id):
    """The workflow's run directory from the workflow database, or ""."""
    if not workflow_id:
        return ""
    from runtime_support.db_access.drona_workflow import workflow_location
    return workflow_location(str(workflow_id))


def enrich_retriever_output(output, workflow_id, download_base, file_app_url):
    """For the retriever route: JSON text in, enriched JSON text out. Invalid JSON is returned unchanged
    (the browser then shows its "Unable to show this content" note)."""
    import json
    try:
        data = json.loads(output)
    except (TypeError, ValueError):
        return output
    if not isinstance(data, dict):
        return output
    run_dir = run_dir_of(workflow_id)
    if not run_dir:
        data["files"] = []
        data.pop("folder", None)
        return json.dumps(data)
    data["_workflow"] = str(workflow_id)
    return json.dumps(enrich_downloads(data, run_dir, download_base, file_app_url))


def download_route():
    """GET /download?workflow=<id>&path=<path relative to the run directory>"""
    from flask import request, send_file
    from .error_handler import APIError

    workflow_id = request.args.get("workflow", "")
    rel = request.args.get("path", "")
    run_dir = run_dir_of(workflow_id)
    if not run_dir:
        raise APIError("Unknown workflow", status_code=404)
    full = resolve_in_dir(run_dir, rel)
    if not full:
        raise APIError("Only files in the workflow's directory can be downloaded", status_code=403)
    if not downloadable(full):
        raise APIError("File not found or not readable: %s" % rel, status_code=404)
    return send_file(full, as_attachment=True, download_name=os.path.basename(full))
