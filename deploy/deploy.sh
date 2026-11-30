#!/usr/bin/env bash
# Puts the site build on the VPS as a new release, then checks it.
#
#   bash deploy/deploy.sh deploy@203.0.113.10 https://wallet.example.com
#
# Run it from Linux, WSL or Git Bash, after "npm run build" in web/react-app.
# It needs ssh, tar, sha256sum and curl on this machine, and the server set
# up as deploy/README.md says.
#
# What it does:
# 1. Writes the SHA-256 of every file of the build to SHA256SUMS.
# 2. Copies the build to <base>/releases/<time>/site on the server, with
#    SHA256SUMS next to it, outside what nginx serves.
# 3. Checks every file there against SHA256SUMS. Stops if one differs.
# 4. Points <base>/current at the new release in one rename.
# 5. Asks the live site for its headers and index.html. If one header is
#    missing or different, or the page is not the one just sent, it points
#    current back at the release that was there before.
# 6. Keeps the last five releases.
#
# PW_BASE sets <base> (default /srv/paperwallet). Nothing here needs root.
set -euo pipefail
unset CDPATH

fail() {
  echo "deploy: $1" >&2
  exit 1
}

[ "$#" -eq 2 ] || fail "usage: bash deploy/deploy.sh <user@host> <https://site>"
target="$1"
site_url="${2%/}"

case "$target" in
  -*|*[!A-Za-z0-9@._:-]*) fail "'$target' does not look like user@host." ;;
esac
case "$site_url" in
  https://*) ;;
  *) fail "the site address must start with https://" ;;
esac

base="${PW_BASE:-/srv/paperwallet}"
case "$base" in
  /*) ;;
  *) fail "PW_BASE must be a full path." ;;
esac
case "$base" in
  *[!A-Za-z0-9/._-]*|*/../*|*/..) fail "PW_BASE holds characters this script does not pass to a shell." ;;
esac

for tool in ssh tar sha256sum curl; do
  command -v "$tool" >/dev/null 2>&1 || fail "$tool is not installed here."
done

here="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
root="$(cd -P -- "$here/.." && pwd -P)"
build="$root/web/react-app/build"
snippet="$here/nginx/paperwallet-security-headers.conf"

[ -f "$build/index.html" ] || fail "no build in $build. Run npm run build in web/react-app first."
[ -f "$snippet" ] || fail "$snippet is missing."

release="$(date -u +%Y%m%dT%H%M%SZ)"
dir="$base/releases/$release"

stage="$(mktemp -d)" || fail "could not make a scratch directory."
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/site"
cp -R -- "$build/." "$stage/site/"
# Source maps stay here: nginx would not serve them anyway.
find "$stage/site" -type f -name '*.map' -exec rm -f -- {} +
(cd "$stage/site" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) > "$stage/SHA256SUMS"
echo "deploy: $(wc -l < "$stage/SHA256SUMS" | tr -d ' ') files, release $release"

# 2 and 3. The release name and base are checked above, so they are safe in
# the remote command line.
tar -C "$stage" -cf - site SHA256SUMS | ssh -- "$target" "
  set -eu
  umask 022
  mkdir -p '$dir'
  tar -xf - --no-same-owner -C '$dir'
  cd '$dir/site'
  if ! sha256sum --quiet --strict -c ../SHA256SUMS; then
    cd / && rm -rf -- '$dir'
    exit 1
  fi
  chmod -R u=rwX,go=rX '$dir'
" || fail "the copy on the server is incomplete or differs. It was removed; current was not changed."

# 4. ln then mv -T: the link is replaced in one rename, never missing.
previous="$(ssh -- "$target" "
  set -eu
  cd '$base'
  readlink current 2>/dev/null || true
  ln -sfn 'releases/$release/site' .current.new
  mv -T .current.new current
")" || fail "could not switch current to the new release."
echo "deploy: current -> releases/$release/site (was: ${previous:-nothing})"
# It goes back into a remote command, so only a name this script makes is kept.
if ! printf '%s' "$previous" | grep -Eqx 'releases/[0-9]{8}T[0-9]{6}Z/site'; then
  [ -z "$previous" ] || echo "deploy: current pointed at '$previous', not at a release of this script: no going back to it." >&2
  previous=""
fi

rollback() {
  if [ -n "$previous" ]; then
    ssh -- "$target" "set -eu; cd '$base'; ln -sfn '$previous' .current.new; mv -T .current.new current" \
      && echo "deploy: current is back on $previous." >&2
  else
    echo "deploy: there was no release before this one to go back to." >&2
  fi
  fail "$1"
}

# 5. The headers the site must send, read from the nginx snippet.
headers="$(curl -sS --proto '=https' --max-time 20 -o "$stage/index.html" -D - "$site_url/")" \
  || rollback "could not reach $site_url."
headers="$(printf '%s\n' "$headers" | tr -d '\r')"
cmp -s "$stage/index.html" "$stage/site/index.html" \
  || rollback "$site_url/ does not answer with the index.html of this release."

missing=0
while IFS='|' read -r name value; do
  [ -n "$name" ] || continue
  lower="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]')"
  got="$(printf '%s\n' "$headers" | sed -n "s/^$lower: //Ip" | head -n 1)"
  if [ "$got" != "$value" ]; then
    echo "deploy: $name is '${got:-missing}', expected '$value'" >&2
    missing=$((missing + 1))
  fi
done < <(sed -n 's/^add_header \([A-Za-z-]*\) "\(.*\)" always;$/\1|\2/p' "$snippet")
[ "$missing" -eq 0 ] || rollback "$missing security header(s) wrong on $site_url."
echo "deploy: headers and index.html checked on $site_url."

# 6. Older releases go. The names are the script's own timestamps.
ssh -- "$target" "
  set -eu
  cd '$base/releases'
  ls -1 | grep -E '^[0-9]{8}T[0-9]{6}Z\$' | sort -r | tail -n +6 | while read -r old; do
    [ \"releases/\$old/site\" = \"\$(readlink ../current)\" ] || rm -rf -- \"\$old\"
  done
" || echo "deploy: could not remove old releases. The new one is live." >&2

echo "deploy: done. SHA-256 of index.html: $(sha256sum "$stage/site/index.html" | cut -d ' ' -f 1)"
