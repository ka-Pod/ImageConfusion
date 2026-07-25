#!/bin/bash
# scripts/dev.sh — dev server wrapper with auto-cleanup
# Git Bash (Windows): closing the terminal triggers EXIT trap → kills bun child processes

cleanup() {
  echo "Shutting down dev servers..."
  kill $(jobs -p) 2>/dev/null
  wait 2>/dev/null
  echo "Done."
}
trap cleanup EXIT INT TERM

echo "Starting dev servers..."
bun run --parallel dev:server dev:client
