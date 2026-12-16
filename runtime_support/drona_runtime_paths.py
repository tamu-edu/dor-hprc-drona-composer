#!/usr/bin/env python3
"""Where shared runtime_support files live.

No dependencies outside the standard library, so the app (views), the engine and
retriever scripts can all import it. It answers two questions:

- find_retriever(name): which file runs for a retriever name. Search order:
  schedulers/<scheduler>/retrievers/ -> retrievers/.
  (The environment's own directory is searched before this, by the caller.)
- scheduler_dir(): where the active scheduler's files live.

The scheduler is DRONA_SCHEDULER (set by the app from "scheduler" in
config.yml), default "slurm".
"""
import os
import re

RUNTIME_DIR = os.path.dirname(os.path.abspath(__file__))


def scheduler_name():
    name = (os.environ.get("DRONA_SCHEDULER") or "slurm").strip().lower()
    return name if re.fullmatch(r"\w+", name) else "slurm"


def scheduler_dir(name=None):
    return os.path.join(RUNTIME_DIR, "schedulers", name or scheduler_name())


def retriever_dirs():
    return [
        os.path.join(scheduler_dir(), "retrievers"),
        os.path.join(RUNTIME_DIR, "retrievers"),
    ]


def find_retriever(name):
    """Full path of a shared retriever, or None. name may contain subdirectories
    but must stay inside the search directories."""
    if not name or os.path.isabs(name):
        return None
    for base in retriever_dirs():
        path = os.path.normpath(os.path.join(base, name))
        if path.startswith(base + os.sep) and os.path.isfile(path):
            return path
    return None



# Templates for JSON staticText ("format": "json"). Only these extensions are served.
TEMPLATE_EXTENSIONS = (".html",)
BUILTIN_TEMPLATE_PREFIX = "builtin:"


def template_dirs():
    return [
        os.path.join(scheduler_dir(), "templates"),
        os.path.join(RUNTIME_DIR, "templates"),
    ]


def _inside(base, name):
    """base/name if it is an existing template file inside base (symlinks resolved), else None."""
    base = os.path.realpath(base)
    path = os.path.realpath(os.path.join(base, name))
    if path.startswith(base + os.sep) and path.endswith(TEMPLATE_EXTENSIONS) and os.path.isfile(path):
        return path
    return None


def find_template(name, env_dir=None):
    """Full path of a staticText template, or None.

    "builtin:<name>"  -> runtime_support/templates/builtin/<name>.html
    relative path     -> the environment's directory, then schedulers/<scheduler>/templates/, then templates/
    The file must end in .html and stay inside the directory it was found in.
    """
    if not name or os.path.isabs(name):
        return None
    if name.startswith(BUILTIN_TEMPLATE_PREFIX):
        builtin = name[len(BUILTIN_TEMPLATE_PREFIX):]
        if not re.fullmatch(r"[\w-]+", builtin):
            return None
        return _inside(os.path.join(RUNTIME_DIR, "templates", "builtin"), builtin + ".html")
    for base in ([env_dir] if env_dir else []) + template_dirs():
        path = _inside(base, name)
        if path:
            return path
    return None
