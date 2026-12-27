#!/usr/bin/env bash
# Builds and runs the whole game on this computer without Docker.
# See "Running Locally Without Docker" in doc/development.md.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
repo_dir=$PWD
run_dir=""
pids=()
names=()

fail() {
  echo "Error: $*" >&2
  exit 1
}

cleanup() {
  trap '' INT TERM HUP
  # If the terminal window was closed, echo fails. Continue anyway, or the
  # services stay running.
  set +e
  if [ ${#pids[@]} -gt 0 ]; then
    echo "Stopping the game..."
    kill "${pids[@]}" 2>/dev/null
    wait "${pids[@]}" 2>/dev/null
  fi
  if [ -n "$run_dir" ]; then
    rm -rf "$run_dir"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

require_tool() {
  command -v "$1" >/dev/null || fail "$1 is not installed. $2"
}

use_project_node() {
  local wanted current node_path
  wanted=$(cat .nvmrc)
  current=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)
  if [ "$current" = "$wanted" ]; then
    return
  fi

  command -v fnm >/dev/null ||
    fail "Node $wanted is required, found ${current:-none}. Install fnm with: brew install fnm && fnm install $wanted"
  # Only borrow the path from fnm. Running under "fnm exec" would put an extra
  # process between the terminal and this script, which complicates shutdown.
  node_path=$(fnm exec --using="$wanted" node -p process.execPath 2>/dev/null) ||
    fail "Node $wanted is not installed. Run: fnm install $wanted"
  export PATH="${node_path%/*}:$PATH"
}

require_free_port() {
  if nc -z localhost "$1" 2>/dev/null; then
    fail "Port $1 is already in use. To see what uses it, run: lsof -i :$1"
  fi
}

# start NAME PORT COMMAND... runs a service and waits until its port opens.
start() {
  local name=$1 port=$2 pid
  shift 2
  "$@" &
  pid=$!
  pids+=("$pid")
  names+=("$name")
  for _ in $(seq 60); do
    kill -0 "$pid" 2>/dev/null || fail "The $name stopped during startup."
    if nc -z 127.0.0.1 "$port" 2>/dev/null; then
      return
    fi
    sleep 0.5
  done
  fail "The $name did not open port $port in 30 seconds."
}

run_backend() {
  cd "$run_dir"
  LISTEN_ADDRESS=127.0.0.1:8080 GAME_STORE=memory exec ./backend
}

run_frontend() {
  NODE_ENV=production exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
}

run_nginx() {
  exec nginx -e stderr -p "$run_dir" -c "$repo_dir/scripts/nginx-local.conf"
}

use_project_node
require_tool npm "It comes with Node."
require_tool go "Run: brew install go"
require_tool nginx "Run: brew install nginx"
for port in 8000 3000 8080; do
  require_free_port "$port"
done

# Keep the Mac and the display awake until this script exits. Sleep pauses the
# build, drops the game connections, and turns the projector dark.
caffeinate -dis -w $$ &

# npm writes this file last, so it is missing after an interrupted install.
if [ ! -f node_modules/.package-lock.json ]; then
  echo "Installing npm packages..."
  npm ci
fi

# The backend reads games/ from its working directory and writes uploads there.
# A temporary directory keeps uploaded pictures and music out of the repo.
run_dir=$(mktemp -d)
ln -s "$repo_dir/games" "$run_dir/games"

echo "Building the backend..."
(cd backend && go build -o "$run_dir/backend" .)
echo "Building the frontend..."
npm run build

start backend 8080 run_backend
start frontend 3000 run_frontend
start proxy 8000 run_nginx

echo
echo "The game is ready: http://localhost:8000"
echo "Press Ctrl+C to stop it."

# Check each pid by itself: "kill -0" with several pids succeeds if any is alive.
while true; do
  for i in "${!pids[@]}"; do
    kill -0 "${pids[$i]}" 2>/dev/null || fail "The ${names[$i]} stopped. See the messages above."
  done
  sleep 1
done
