#!/usr/bin/env bash
# helm-ios doctor: is this Mac ready to build, test and ship Helm iOS?
# Exit 1 if any REQUIRED check fails. --json prints the results; --brief prints one summary line.
# shellcheck source=common.sh
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

# Its own results file: a session starting mid-verify must not wipe the verify results.
RESULTS_FILE="$HELM_OUT/doctor.jsonl"

MODE="human"
for a in "$@"; do
  case "$a" in --json) MODE=json ;; --brief) MODE=brief ;; esac
done

reset_results
if [ "$MODE" != human ]; then exec 3>&1; exec 1>/dev/null; fi

# check <name> <required|recommended> <hint> <command...>
check() {
  local name="$1" level="$2" hint="$3" out first
  shift 3
  if out="$("$@" 2>&1)"; then
    first="${out%%$'\n'*}"
    record "$name" ok "$first"
  else
    if [ "$level" = required ]; then record "$name" fail "$hint"; else record "$name" warn "$hint"; fi
  fi
}

app_exists() { [ -d "/Applications/$1.app" ] || [ -d "$HOME/Applications/$1.app" ]; }

xcode_version_ok() {
  local v major
  # Read all of the output: piping into head can kill xcodebuild with SIGPIPE.
  v="$(xcodebuild -version 2>/dev/null)" || return 1
  v="${v%%$'\n'*}"
  major="$(major_of "$v")"
  [ -n "$major" ] && [ "$major" -ge "$HELM_MIN_XCODE_MAJOR" ] || { echo "$v (need $HELM_MIN_XCODE_MAJOR or newer)"; return 1; }
  echo "$v"
}

ios_runtime() {
  xcrun simctl list runtimes -j | jq -er '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS")))]|sort_by(.version)|last|.name'
}

sim_present() {
  local u; u="$(sim_udid)" || true; [ -n "$u" ] && echo "$HELM_SIM_NAME ($u)"
}

disk_free_ok() {
  local gb
  gb="$(df -g "$HOME" 2>/dev/null | awk 'NR==2{print $4}')"
  [ -n "$gb" ] && [ "$gb" -ge 15 ] && echo "${gb} GB free"
}

# Reads the config files. `claude mcp list` would start every server to health-check it
# (about 1.2 GB, at every session start through the session-doctor hook).
mcp_registered() {
  local name="$1" cfg="${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json"
  { [ -f "$cfg" ] && jq -e --arg n "$name" --arg r "$HELM_REPO" \
      '.mcpServers[$n] // .projects[$r].mcpServers[$n]' "$cfg" >/dev/null 2>&1; } \
    || jq -e --arg n "$name" '.mcpServers[$n]' "$HELM_REPO/.mcp.json" >/dev/null 2>&1 \
    || return 1
  echo "registered"
}

step "system"
check macOS required "macOS not detected; this kit runs on a Mac" sw_vers -productVersion
check xcode-select required "run: sudo xcode-select -s /Applications/Xcode.app" xcode-select -p
check xcode required "install Xcode $HELM_MIN_XCODE_MAJOR or newer (Apple requires it for App Store uploads)" xcode_version_ok
check iphone-sdk required "open Xcode once and accept the license: sudo xcodebuild -license accept" xcrun --sdk iphonesimulator --show-sdk-version
check ios-runtime required "run: xcodebuild -downloadPlatform iOS" ios_runtime
check simulator required "create or rename a simulator to '$HELM_SIM_NAME' (or set HELM_SIM_NAME)" sim_present
check disk required "free up space; runtimes and derived data need about 15 GB" disk_free_ok

step "toolchain"
check git required "install Xcode command line tools" git --version
check node required "install Node (the repo's .nvmrc or engines field decides the version)" node --version
check npm required "ships with Node" npm --version
check jq required "brew install jq" jq --version
check swiftlint recommended "brew install swiftlint" swiftlint --version
check swift-format recommended "brew install swift-format (or use the copy in Xcode: xcrun swift-format)" bash -c 'command -v swift-format >/dev/null && swift-format --version || xcrun --find swift-format'
check xcbeautify recommended "brew install xcbeautify (readable build output for agents)" xcbeautify --version
check python3 recommended "needed only for the visual diff" python3 --version
check pillow recommended "run: helm-ios setup" "$HELM_VENV/bin/python" -c 'import PIL;print("Pillow",PIL.__version__)'

step "test and debug tools"
check maestro recommended "brew install maestro" maestro --version
check ios-webkit-debug-proxy recommended "brew install ios-webkit-debug-proxy (inspect WKWebView on a real device)" ios_webkit_debug_proxy --version
check safaridriver recommended "enable: Safari > Settings > Developer > Allow remote automation" /usr/bin/safaridriver --version
check xctrace recommended "ships with Xcode" xcrun xctrace version
app_check() { app_exists "$1" && echo "installed"; }
check proxyman recommended "brew install --cask proxyman (needs your password)" app_check Proxyman
check rocketsim recommended "install from rocketsim.app (no Homebrew cask)" app_check RocketSim

step "agent tooling"
check claude recommended "install Claude Code" claude --version
check mcp-xcode recommended "claude mcp add --scope user xcode -- xcrun mcpbridge" mcp_registered xcode
# Registered as XcodeBuildMCP: the apple-ui-craft agents call its tools by that name. Tapping, dark mode and typing are
# off unless MOBILEBUILDMCP_ENABLED_WORKFLOWS names ui-automation (the old XCODEBUILDMCP_ prefix is ignored).
simulator_mcp_ok() {
  mcp_registered XcodeBuildMCP >/dev/null || return 1
  jq -e '.mcpServers.XcodeBuildMCP.env.MOBILEBUILDMCP_ENABLED_WORKFLOWS // "" | contains("ui-automation")' \
    "${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json" >/dev/null 2>&1 && echo "registered, ui-automation on"
}
check mcp-simulator recommended "npm i -g mobilebuildmcp, then claude mcp add --scope user XcodeBuildMCP --env MOBILEBUILDMCP_ENABLED_WORKFLOWS=session-management,project-discovery,simulator,simulator-management,ui-automation,debugging,utilities,xcode-ide -- mobilebuildmcp mcp" simulator_mcp_ok
check mcp-maestro recommended "claude mcp add --scope user maestro -- maestro mcp" mcp_registered maestro
check mcp-safari recommended "claude mcp add --scope user safari-mcp -- /usr/bin/safaridriver --mcp" mcp_registered safari-mcp
check xcode-mcp-bridge recommended "needs Xcode with Intelligence > Model Context Protocol > Allow External Agents on" xcrun --find mcpbridge

step "repo"
repo_has() { [ -e "$HELM_REPO/$1" ] && echo "$1"; }
check xcodeproj required "set HELM_PROJECT; looked for $HELM_PROJECT" repo_has "$HELM_PROJECT"
check capacitor-config required "capacitor.config.ts not found at the repo root" repo_has capacitor.config.ts
check node_modules recommended "run: npm ci" repo_has node_modules/.bin/cap

shipping_env() { [ -n "${ASC_KEY_ID:-}" ] && [ -n "${ASC_ISSUER_ID:-}" ] && [ -f "${ASC_KEY_PATH/#\~/$HOME}" ] && echo "App Store Connect key present"; }
check asc-key recommended "TestFlight upload needs ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH (see helm-ios.env.example)" shipping_env

fails="$(count_status fail)"; warns="$(count_status warn)"; oks="$(count_status ok)"

if [ "$MODE" != human ]; then exec 1>&3; fi
case "$MODE" in
  json)  jq -s --argjson f "$fails" --argjson w "$warns" '{ready:($f==0),failures:$f,warnings:$w,checks:.}' "$RESULTS_FILE" ;;
  brief) printf 'helm-ios doctor: %s ok, %s warn, %s fail%s\n' "$oks" "$warns" "$fails" \
           "$( [ "$fails" -gt 0 ] && echo ' (run: helm-ios doctor)' )" ;;
  human) printf '\n%s ok, %s warn, %s fail\n' "$oks" "$warns" "$fails" ;;
esac
[ "$fails" -eq 0 ]
