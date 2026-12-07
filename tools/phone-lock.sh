#!/usr/bin/env bash
# One thread at a time on the test phone. Every checkout of this repository
# (the main one and its worktrees) shares one lock file beside the main checkout.
#
#   tools/phone-lock.sh take <thread>     claim the phone, or fail and show who has it
#   tools/phone-lock.sh release <thread>  give it back (only the holder can)
#   tools/phone-lock.sh status            show who has it
#
# Take it before any adb command and release it when the phone check is cleaned
# up. A lock that looks abandoned is for the user to clear, not another thread.
set -euo pipefail
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
COMMON_DIR="$(git -C "$PROJECT_ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(cd "$COMMON_DIR/.." && pwd)"
LOCK="$(dirname "$MAIN_ROOT")/.sol-phone.lock"

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
holder() { sed -n 's/^thread=//p' "$LOCK" 2>/dev/null; }

case "${1:-}" in
  take)
    [ -n "${2:-}" ] || usage
    if ( set -o noclobber; printf 'thread=%s\nsince=%s\ncheckout=%s\n' "$2" "$(date -Iseconds)" "$PROJECT_ROOT" > "$LOCK" ) 2>/dev/null; then
      echo "Phone taken by $2."
    elif [ "$(holder)" = "$2" ]; then
      echo "$2 already has the phone."
    else
      echo "The phone is in use:" >&2; cat "$LOCK" >&2; exit 1
    fi
    ;;
  release)
    [ -n "${2:-}" ] || usage
    if [ ! -e "$LOCK" ]; then
      echo "The phone was not taken."
    elif [ "$(holder)" = "$2" ]; then
      rm -f -- "$LOCK"; echo "Phone released by $2."
    else
      echo "Only the holder can release the phone:" >&2; cat "$LOCK" >&2; exit 1
    fi
    ;;
  status)
    if [ -e "$LOCK" ]; then cat "$LOCK"; else echo "The phone is free."; fi
    ;;
  *) usage ;;
esac
