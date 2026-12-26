#!/bin/bash
# Run a CPU-heavy command (browser render, Blender, vite build) in one of 3 shared slots, so
# several people working on this machine at once do not overload it:  tools/heavy.sh <cmd...>
while true; do
  for i in 1 2 3; do
    exec 9>"/tmp/heavy-slot-$i.lock"
    if flock -n 9; then "$@"; exit $?; fi
  done
  sleep 1
done
