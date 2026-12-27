#!/bin/bash
# Share the output of a command between retrievers that ask the same thing within a few seconds (several
# elements on a page, several tabs). Source this file, then:
#
#   source "$DRONA_RUNTIME_DIR/retrievers/drona_cache.sh"
#   rows=$(drona_cached 10 my_command arg1 arg2) || exit 1
#
# The command may be a function. Its output must depend only on its arguments, which are the cache key
# (together with the function's code). Calls at the same moment wait for the first one instead of
# running the command again. Only successful output is kept; a failure is passed on and tried again next time.
# Per user and per host, in /tmp. If that can't be used, the command just runs.

# _drona_cache_fresh <file> <seconds>
_drona_cache_fresh() {
    local now changed
    changed=$(stat -c %Y "$1" 2>/dev/null) || return 1
    printf -v now '%(%s)T' -1
    (( now >= changed && now - changed < $2 ))
}

# drona_cached <seconds> <command> [args...]
drona_cached() {
    local seconds=$1 dir="${DRONA_CACHE_DIR:-/tmp/drona-cache-$UID}" key file
    shift
    mkdir -m 700 "$dir" 2>/dev/null
    # /tmp is shared: only use a real directory of our own
    if [[ -L "$dir" || ! -d "$dir" || ! -O "$dir" ]]; then
        "$@"
        return
    fi
    key=$({ declare -f "$1"; printf '%s\0' "$@"; } | sha1sum)
    file="$dir/${key%% *}"
    if _drona_cache_fresh "$file" "$seconds"; then
        cat "$file"
        return
    fi
    if ! { : >> "$file.lock"; } 2>/dev/null; then
        "$@"
        return
    fi
    (
        # After 5 s of waiting: run it ourselves
        flock -w 5 9
        if _drona_cache_fresh "$file" "$seconds"; then
            cat "$file"
            exit
        fi
        output=$("$@" 9>&-)
        code=$?
        [[ -n "$output" ]] && printf '%s\n' "$output"
        if [[ $code -eq 0 ]]; then
            if { printf '%s' "${output:+$output$'\n'}" > "$file.$BASHPID"; } 2>/dev/null; then
                mv -f "$file.$BASHPID" "$file"
            else
                rm -f "$file.$BASHPID"
            fi
            find "$dir" -type f -mmin +60 -delete 2>/dev/null
        fi
        exit $code
    ) 9>> "$file.lock"
}
