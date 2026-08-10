#!/usr/bin/env bash
#
# EXXY portal installer — bare-metal Ubuntu install.
#
# Run on a fresh Ubuntu 22.04 / 24.04 box:
#   curl -fsSL https://raw.githubusercontent.com/fraland42/exxy/main/installer.sh | sudo bash
#   # or, from a local checkout:
#   sudo ./installer.sh
#
# Idempotent — safe to re-run. Each step detects existing state and skips.
#
# This is the secondary install path; the primary path is `docker compose up -d`
# (see Dockerfile + docker-compose.yml). This script exists for users who
# want a real systemd unit and direct host filesystem access.

set -euo pipefail

# ---------- preflight --------------------------------------------------------

if [[ $EUID -ne 0 ]]; then
  echo "This installer must run as root (try: sudo ./installer.sh)" >&2
  exit 1
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This installer targets Ubuntu/Debian (apt-get not found)." >&2
  echo "For other distros, use the Docker path: docker compose up -d" >&2
  exit 1
fi

. /etc/os-release
case "${ID:-}_${VERSION_ID:-}" in
  ubuntu_22.04|ubuntu_24.04|debian_12*) ;;
  *)
    echo "Detected ${PRETTY_NAME:-unknown}. This installer is tested on Ubuntu 22.04/24.04 and Debian 12." >&2
    echo "Continuing anyway — apt should still work on most Debian-family distros." >&2
    ;;
esac

# ---------- paths ------------------------------------------------------------

EXXY_USER="${EXXY_USER:-exxy}"
EXXY_HOME="/opt/exxy"
EXXY_APP="${EXXY_HOME}/application"
EXXY_DATA="${EXXY_APP}/data"
EXXY_ENV_FILE="/etc/exxy/exxy.env"
EXXY_SERVICE_SRC="$(cd "$(dirname "$0")" && pwd)/systemd/exxy.service"
EXXY_SERVICE_DST="/etc/systemd/system/exxy.service"

# ---------- helpers ----------------------------------------------------------

log()  { printf '\033[1;33m[exxy]\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m[exxy]\033[0m %s\n' "$*" >&2; exit 1; }

prompt_secret() {
  # $1 = env var name, $2 = human label, $3 = optional default empty
  local var="$1" label="$2" current="${!1:-}"
  local value=""
  if [[ -n "$current" && "$current" != "replace-me"* ]]; then
    log "$label already set in $EXXY_ENV_FILE (skip — delete the line to re-prompt)"
    return
  fi
  read -r -s -p "[exxy] $label (input hidden, Enter to skip): " value
  echo
  if [[ -n "$value" ]]; then
    # shellcheck disable=SC2086
    export "$var=$value"
  fi
}

# ---------- step 1: system packages ------------------------------------------

log "Installing system packages (git, curl, ca-certificates)"
apt-get update -qq
apt-get install -y -qq --no-install-recommends git curl ca-certificates

# ---------- step 2: Node.js 20 ------------------------------------------------

if command -v node >/dev/null 2>&1 && [[ "$(node -v)" == v20* || "$(node -v)" == v22* || "$(node -v)" == v24* ]]; then
  log "Node $(node -v) already installed"
else
  log "Installing Node 20 via NodeSource"
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y -qq --no-install-recommends nodejs
fi

node -v
npm -v

# ---------- step 3: exxy user -------------------------------------------------

if id "$EXXY_USER" >/dev/null 2>&1; then
  log "User '$EXXY_USER' already exists"
else
  log "Creating user '$EXXY_USER'"
  useradd --system --home "$EXXY_HOME" --shell /usr/sbin/nologin "$EXXY_USER"
fi

# ---------- step 4: copy the application -------------------------------------

if [[ -d "$EXXY_APP" ]]; then
  log "App directory $EXXY_APP already exists — leaving in place"
  log "If you want to update, run: cd $EXXY_APP && git pull && sudo systemctl restart exxy"
else
  log "Cloning application to $EXXY_APP"
  mkdir -p "$EXXY_HOME"
  cp -r "$(cd "$(dirname "$0")" && pwd)/." "$EXXY_APP/"
fi

# Ensure data dir exists and is writable by exxy
mkdir -p "$EXXY_DATA/projects"
chown -R "$EXXY_USER:$EXXY_USER" "$EXXY_HOME"
chmod 750 "$EXXY_HOME"

# ---------- step 5: install npm deps -----------------------------------------

if [[ -d "$EXXY_APP/node_modules" ]]; then
  log "node_modules already installed (skipping)"
else
  log "Installing npm dependencies"
  ( cd "$EXXY_APP" && npm ci --omit=dev --no-audit --no-fund )
fi

# ---------- step 6: write the env file ---------------------------------------

mkdir -p /etc/exxy
chmod 755 /etc/exxy

if [[ ! -f "$EXXY_ENV_FILE" ]]; then
  log "Creating $EXXY_ENV_FILE"
  cp "$EXXY_APP/.env.example" "$EXXY_ENV_FILE"
fi

# shellcheck disable=SC1090
set -a; source "$EXXY_ENV_FILE"; set +a

# Generate SESSION_SECRET if missing or still placeholder.
if [[ -z "${SESSION_SECRET:-}" || "${SESSION_SECRET:-}" == replace-me* ]]; then
  log "Generating SESSION_SECRET"
  SESSION_SECRET="$(node -e 'console.log(require("crypto").randomBytes(48).toString("hex"))')"
  # Replace the line in-place. sed works even when SESSION_SECRET contains
  # characters that would confuse other parsers.
  sed -i "s|^SESSION_SECRET=.*|SESSION_SECRET=${SESSION_SECRET}|" "$EXXY_ENV_FILE"
fi

# Prompt for any AI provider keys that aren't set yet. Users can skip
# individual providers — the portal hides those models from dropdowns.
log "AI provider keys (press Enter to skip any):"
prompt_secret OPENAI_API_KEY    "OpenAI API key"
prompt_secret ANTHROPIC_API_KEY "Anthropic API key"
prompt_secret STABILITY_API_KEY "Stability API key"
prompt_secret REPLICATE_API_TOKEN "Replicate API token"
prompt_secret TOGETHER_API_KEY  "Together API key"
prompt_secret FAL_KEY           "fal.ai key"

# Write the keys that were set into the env file (only if non-empty).
for key in OPENAI_API_KEY ANTHROPIC_API_KEY STABILITY_API_KEY REPLICATE_API_TOKEN TOGETHER_API_KEY FAL_KEY; do
  val="${!key:-}"
  if [[ -n "$val" ]]; then
    if grep -q "^${key}=" "$EXXY_ENV_FILE" && [[ -n "$(grep "^${key}=" "$EXXY_ENV_FILE" | cut -d= -f2-)" ]]; then
      : # already set, leave alone
    else
      # Append. If the line exists empty, replace it instead.
      if grep -q "^${key}=$" "$EXXY_ENV_FILE"; then
        sed -i "s|^${key}=$|${key}=${val}|" "$EXXY_ENV_FILE"
      else
        echo "${key}=${val}" >> "$EXXY_ENV_FILE"
      fi
    fi
  fi
done

chmod 600 "$EXXY_ENV_FILE"
chown root:root "$EXXY_ENV_FILE"

# ---------- step 7: install systemd unit -------------------------------------

if [[ ! -f "$EXXY_SERVICE_SRC" ]]; then
  fail "Cannot find systemd unit at $EXXY_SERVICE_SRC — installer must run from the repo root"
fi

install -m 644 "$EXXY_SERVICE_SRC" "$EXXY_SERVICE_DST"
log "Installed $EXXY_SERVICE_DST"

systemctl daemon-reload
systemctl enable exxy.service >/dev/null 2>&1 || true

if systemctl is-active --quiet exxy.service; then
  log "Restarting exxy.service to pick up env changes"
  systemctl restart exxy.service
else
  log "Starting exxy.service"
  systemctl start exxy.service
fi

# ---------- done ------------------------------------------------------------

sleep 1
if systemctl is-active --quiet exxy.service; then
  log "✓ exxy.service is running"
  log "  Portal: http://$(hostname -I | awk '{print $1}'):3000"
  log "  Status: sudo systemctl status exxy"
  log "  Logs:   sudo journalctl -u exxy -f"
else
  log "exxy.service did not start cleanly — check:"
  log "  sudo journalctl -u exxy -n 50 --no-pager"
  exit 1
fi