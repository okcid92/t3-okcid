#!/usr/bin/env bash
# Linux: bring in Melvyn's last tested version, build T3 Okcid, try it, then install it.
#   okcid/update.sh              update; run it again to finish after a conflict or once the app is closed
#   okcid/update.sh --rollback   put the previous app back (run it again to undo)
# Nothing is pushed. The code and the installed app only change once the new app has started.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
app="${T3_OKCID_APP:-$HOME/.local/opt/t3-okcid}"
share="${XDG_DATA_HOME:-$HOME/.local/share}"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/t3-okcid"
state="${XDG_STATE_HOME:-$HOME/.local/state}/t3-okcid"
staged="$cache/staged"
work="$repo-update" # separate copy of the code: merged and built there
melvyn="${T3_MELVYN_URL:-https://github.com/Melvynx/t3code-custom.git}"
# Name of the last commit that Melvyn's own checks built and opened.
ready="${T3_MELVYN_READY:-https://github.com/Melvynx/t3code-custom/releases/download/interface/ready}"

say() { echo "==> $*"; }
die() { echo "ERREUR : $*" >&2; exit 1; }
get() { curl -fsSL --retry 3 --connect-timeout 20 "$@"; }

running() {
  local exe
  for exe in /proc/[0-9]*/exe; do
    [[ "$(readlink "$exe" 2>/dev/null)" != "$app/"* ]] || return 0
  done
  return 1
}

drop_work() {
  [[ ! -e "$work" ]] || git -C "$repo" worktree remove --force "$work"
  git -C "$repo" worktree prune
}

# The exact Node.js of package.json, from nodejs.org.
use_node() {
  local version arch name tmp
  version="$(sed -nE 's/^[[:space:]]*"node":[[:space:]]*"([0-9.]+)".*/\1/p' "$1/package.json" | head -1)"
  [[ -n "$version" ]] || die "version de Node.js introuvable dans package.json"
  case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) die "processeur non géré" ;; esac
  name="node-v$version-linux-$arch"
  if [[ ! -x "$cache/$name/bin/node" ]]; then
    say "Télécharge Node.js $version"
    tmp="$(mktemp -d "$cache/node.XXXXXX")"
    get -o "$tmp/$name.tar.xz" "https://nodejs.org/dist/v$version/$name.tar.xz"
    get -o "$tmp/sums" "https://nodejs.org/dist/v$version/SHASUMS256.txt"
    (cd "$tmp" && grep " $name.tar.xz\$" sums | sha256sum -c --quiet -) || die "Node.js : fichier altéré"
    tar -xJf "$tmp/$name.tar.xz" -C "$tmp"
    mv "$tmp/$name" "$cache/$name"
    rm -rf "$tmp"
  fi
  export PATH="$cache/$name/bin:$PATH"
}

# The official .deb of a tag, checked against the sum GitHub publishes. Sets $deb.
get_deb() {
  local tag="$1" name sum
  name="T3-Code-${tag#v}-$(dpkg --print-architecture).deb"
  deb="$cache/$name"
  sum="$(get "https://api.github.com/repos/pingdotgg/t3code/releases/tags/$tag" |
    node -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>console.log(JSON.parse(t).assets.find(a=>a.name===process.argv[1])?.digest?.replace("sha256:","")??""))' "$name")"
  [[ -n "$sum" ]] || die "$name introuvable dans la version $tag"
  if ! echo "$sum  $deb" | sha256sum -c --status - 2>/dev/null; then
    say "Télécharge $name"
    get -o "$deb.part" "https://github.com/pingdotgg/t3code/releases/download/$tag/$name"
    echo "$sum  $deb.part" | sha256sum -c --status - || die "$name : fichier altéré"
    rm -f "$cache"/T3-Code-*.deb
    mv "$deb.part" "$deb"
  fi
}

# Start the server of an app on empty data and load its page.
smoke_test() (
  local dir="$1" tmp port pid ok=1 name
  for name in $(compgen -e T3CODE_ || true); do unset "$name"; done
  tmp="$(mktemp -d)"
  port="$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
  T3CODE_HOME="$tmp" T3CODE_TELEMETRY_ENABLED=false ELECTRON_RUN_AS_NODE=1 \
    "$dir/t3code" "$dir/resources/app/apps/server/dist/bin.mjs" serve "$tmp" \
    --base-dir "$tmp" --host 127.0.0.1 --port "$port" --no-browser >"$tmp/log" 2>&1 &
  pid=$!
  for _ in $(seq 1 60); do
    if curl -fsS -m 2 "http://127.0.0.1:$port/" 2>/dev/null | grep 'id="root"' >/dev/null; then ok=0; break; fi
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  (( ok == 0 )) || tail -20 "$tmp/log" >&2
  rm -rf "$tmp"
  return "$ok"
)

# Prepare in $work the merge of $target. Melvyn rebases his branch on every T3 release, so Git alone
# would compare with a very old commit: his new code is presented as a child of the last commit we took.
merge_melvyn() {
  local base="$1" target="$2" step path
  drop_work
  git -C "$repo" worktree add -q --detach "$work" HEAD
  step="$(git -C "$repo" commit-tree "$target^{tree}" -p "$base" -m "Melvyn $target")"
  echo "$target" > "$state/merging"
  git -C "$work" -c merge.renameLimit=20000 -c merge.directoryRenames=true -c rerere.enabled=true \
    merge -q --no-commit --no-ff "$step" >"$state/merge.log" 2>&1 || true
  git -C "$work" rev-parse -q --verify MERGE_HEAD >/dev/null || { cat "$state/merge.log" >&2; drop_work; die "la fusion n'a pas démarré"; }
  # Removed from this fork on purpose, or its own page.
  git -C "$work" rm -rfq --ignore-unmatch -- melvyn .github/workflows >/dev/null
  path=.github/README.md
  if [[ -n "$(git -C "$work" ls-files -u -- "$path")" ]]; then
    git -C "$work" checkout -q --ours -- "$path" && git -C "$work" add -- "$path"
  fi
}

# Turn the finished merge into a commit whose parents are ours and Melvyn's real one. Sets $next.
finish_merge() {
  local target="$1" conflicts
  conflicts="$(git -C "$work" diff --name-only --diff-filter=U)"
  if [[ -n "$conflicts" ]]; then
    echo "Tes changements et ceux de Melvyn touchent les mêmes lignes :" >&2
    sed 's/^/  /' <<<"$conflicts" >&2
    die "corrige ces fichiers dans $work, fais « git add » dessus, puis relance. Rien n'a changé dans l'app."
  fi
  [[ -z "$(git -C "$work" diff --name-only)" ]] || die "des corrections dans $work ne sont pas ajoutées : « git add », puis relance"
  echo "$target" > "$work/okcid/MELVYN"
  git -C "$work" add okcid/MELVYN
  next="$(git -C "$repo" commit-tree "$(git -C "$work" write-tree)" -p "$(git -C "$work" rev-parse HEAD)" -p "$target" \
    -m "Intègre la version de Melvyn ${target:0:10} (T3 Code $(cat "$work/okcid/BASE"))")"
  # Kept if the build fails: a conflict is never solved twice.
  git -C "$repo" update-ref refs/okcid/next "$next"
  git -C "$work" reset -q --hard "$next"
  rm -f "$state/merging"
}

install_app() {
  local size
  if running; then
    say "La nouvelle version est prête. Ferme T3 Okcid, puis relance okcid/update.sh depuis un autre terminal."
    return 0
  fi
  mkdir -p "$(dirname "$app")"
  if [[ -e "$app" ]]; then
    rm -rf "$cache/previous"
    mkdir -p "$cache/previous"
    cp "$state/installed" "$cache/previous/commit" 2>/dev/null || echo inconnu > "$cache/previous/commit"
    mv "$app" "$cache/previous/app"
  fi
  if ! mv "$staged/app" "$app"; then
    rm -rf "$app"
    [[ ! -e "$cache/previous/app" ]] || mv "$cache/previous/app" "$app"
    die "installation impossible, l'ancienne version est remise"
  fi
  mv "$staged/commit" "$state/installed"
  rm -rf "$staged"
  for size in 48 128 256 512; do
    install -Dm644 "$repo/okcid/logo/$size.png" "$share/icons/hicolor/${size}x$size/apps/t3-okcid.png"
  done
  if [[ ! -e "$share/applications/t3-okcid.desktop" ]]; then
    mkdir -p "$share/applications"
    printf '%s\n' '[Desktop Entry]' Type=Application 'Name=T3 Okcid' "Exec=\"$app/t3code\" %U" Icon=t3-okcid \
      Terminal=false StartupWMClass=dev.okcid.T3Okcid 'Categories=Development;' > "$share/applications/t3-okcid.desktop"
  fi
  say "Installé : T3 Okcid $(cat "$repo/okcid/BASE"). Pour revenir en arrière : okcid/update.sh --rollback"
}

rollback() {
  [[ -x "$cache/previous/app/t3code" ]] || die "aucune version précédente"
  ! running || die "ferme T3 Okcid d'abord"
  mv "$app" "$cache/swap"
  mv "$cache/previous/app" "$app"
  mv "$cache/swap" "$cache/previous/app"
  cp "$state/installed" "$cache/swap-commit" 2>/dev/null || echo inconnu > "$cache/swap-commit"
  mv "$cache/previous/commit" "$state/installed"
  mv "$cache/swap-commit" "$cache/previous/commit"
  say "Version précédente remise. Tes données n'ont pas changé."
}

update() {
  local head base target next deb
  cd "$repo"
  [[ "$(git branch --show-current)" == main ]] || die "le dépôt n'est pas sur la branche main"
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "des modifications ne sont pas enregistrées, fais un commit d'abord"
  head="$(git rev-parse HEAD)"
  next="$head"
  base="$(cat okcid/MELVYN)"

  if [[ -f "$state/merging" ]] && git -C "$work" rev-parse -q --verify MERGE_HEAD >/dev/null 2>&1; then
    [[ "$(git -C "$work" rev-parse HEAD)" == "$head" ]] ||
      die "main a changé depuis la fusion en cours. Pour recommencer : git worktree remove --force \"$work\""
    say "Reprend la fusion en cours"
    finish_merge "$(cat "$state/merging")"
  else
    target="$(get "$ready" | cut -d' ' -f1)"
    [[ "$target" =~ ^[0-9a-f]{40}$ ]] || die "réponse inattendue du dépôt de Melvyn"
    git cat-file -e "$target^{commit}" 2>/dev/null || git fetch -q --no-tags "$melvyn" "$target"
    if git merge-base --is-ancestor "$target" HEAD; then
      say "Rien de nouveau chez Melvyn"
    elif [[ "$(git rev-parse -q --verify refs/okcid/next^1) $(git rev-parse -q --verify refs/okcid/next^2)" == "$head $target" ]]; then
      say "Reprend la version déjà fusionnée"
      next="$(git rev-parse refs/okcid/next)"
    else
      git merge-base --is-ancestor "$base" HEAD || die "okcid/MELVYN ne correspond pas à l'historique"
      say "Nouvelle version de Melvyn : ${target:0:10}"
      merge_melvyn "$base" "$target"
      finish_merge "$target"
    fi
  fi

  if [[ "$next" == "$head" && "$(cat "$state/installed" 2>/dev/null)" == "$head" && -x "$app/t3code" ]]; then
    say "T3 Okcid est à jour"
    return 0
  fi

  if [[ "$(cat "$staged/commit" 2>/dev/null)" != "$next" ]]; then
    if [[ "$(git -C "$work" rev-parse HEAD 2>/dev/null)" != "$next" ]]; then
      drop_work
      git worktree add -q --detach "$work" "$next"
    fi
    use_node "$work"
    get_deb "$(cat "$work/okcid/BASE")"
    say "Construit l'interface (journal : $cache/build.log)"
    if ! "$work/okcid/build-web.sh" >"$cache/build.log" 2>&1; then
      tail -20 "$cache/build.log" >&2
      die "la construction a échoué, rien n'a changé"
    fi
    rm -rf "$staged"
    mkdir -p "$staged"
    "$work/okcid/build-linux.sh" "$deb" "$work/apps/web/dist" "$staged/app" >>"$cache/build.log" 2>&1 ||
      { tail -20 "$cache/build.log" >&2; die "l'assemblage a échoué, rien n'a changé"; }
    say "Essaie la nouvelle app"
    smoke_test "$staged/app" || die "la nouvelle app ne démarre pas, rien n'a changé"
    echo "$next" > "$staged/commit"
    drop_work
  fi

  if [[ "$next" != "$head" ]]; then
    git merge -q --ff-only "$next"
    git update-ref -d refs/okcid/next
    say "Code mis à jour. Pour l'envoyer sur GitHub : git push"
  fi
  install_app
}

main() {
  mkdir -p "$cache" "$state"
  exec 9>"$state/lock"
  flock -n 9 || die "une mise à jour est déjà en cours"
  # /tmp is often in memory, and too small for an unpacked app.
  rm -rf "$cache/tmp"
  mkdir "$cache/tmp"
  export TMPDIR="$cache/tmp"
  case "${1:-}" in
    "") update ;;
    --rollback) rollback ;;
    *) die "usage : okcid/update.sh [--rollback]" ;;
  esac
}

# On one line: the update replaces this file while bash is reading it.
main "$@"; exit
