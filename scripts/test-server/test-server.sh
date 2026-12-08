#!/usr/bin/env bash
# Throwaway Jellyfin 12.4 for write tests (ADR 0008). It listens on 127.0.0.1
# only, its data lives in .test-server/ (git-ignored), and its server name is
# what the integration tests check before they write anything.
#
#   scripts/test-server/test-server.sh up      # create or start it, install the plugin if built
#   scripts/test-server/test-server.sh down    # stop and remove the container (data kept)
#   scripts/test-server/test-server.sh reset   # remove container and data, then up
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$ROOT/.test-server"
NAME="metadata-grid-test"
IMAGE="${JELLYFIN_IMAGE:-jellyfin/jellyfin:12.4}"
PORT="${JELLYFIN_TEST_PORT:-8097}"
PLUGIN_DLL="${PLUGIN_DLL:-$ROOT/src/Jellyfin.Plugin.MetadataGrid/bin/Release/net10.0/Jellyfin.Plugin.MetadataGrid.dll}"

media() {
  local media="$DIR/media"
  [ -f "$media/.generated" ] && return 0
  echo "Generating fixture media in $media"
  mkdir -p "$media"
  # A two-second clip made with the ffmpeg bundled in the Jellyfin image, so nothing else is needed.
  docker run --rm --entrypoint /usr/lib/jellyfin-ffmpeg/ffmpeg -v "$media:/out" "$IMAGE" \
    -loglevel error -y -f lavfi -i color=c=black:s=320x180:d=2 -f lavfi -i anullsrc=r=48000:cl=stereo \
    -t 2 -c:v libx264 -c:a aac -shortest /out/clip.mkv
  cp -R "$ROOT/scripts/test-server/fixtures/." "$media/"
  # Every fixture .nfo gets a video next to it with the same base name.
  find "$media" -name '*.nfo' ! -name 'tvshow.nfo' ! -name 'movie.nfo' -print0 | while IFS= read -r -d '' nfo; do
    cp "$media/clip.mkv" "${nfo%.nfo}.mkv"
  done
  find "$media" -name 'movie.nfo' -print0 | while IFS= read -r -d '' nfo; do
    cp "$media/clip.mkv" "$(dirname "$nfo")/$(basename "$(dirname "$nfo")").mkv"
  done
  rm "$media/clip.mkv"
  touch "$media/.generated"
}

install_plugin() {
  local target="$DIR/config/plugins/MetadataGrid_dev"
  if [ -f "$PLUGIN_DLL" ]; then
    # One copy only: drop versions installed from the catalogue or by hand.
    rm -rf "$DIR/config/plugins/"MetadataGrid_* "$DIR/config/plugins/Metadata Grid_"*
    mkdir -p "$target"
    cp "$PLUGIN_DLL" "$target/"
    echo "Installed plugin from $PLUGIN_DLL"
  else
    echo "Plugin not built ($PLUGIN_DLL missing); starting without it."
  fi
}

up() {
  mkdir -p "$DIR/config" "$DIR/cache"
  media
  install_plugin
  if docker container inspect "$NAME" >/dev/null 2>&1; then
    docker restart "$NAME" >/dev/null
  else
    docker run -d --name "$NAME" \
      -p "127.0.0.1:$PORT:8096" \
      -v "$DIR/config:/config" -v "$DIR/cache:/cache" -v "$DIR/media:/media:ro" \
      "$IMAGE" >/dev/null
  fi
  echo "Waiting for http://127.0.0.1:$PORT ..."
  for _ in $(seq 1 90); do
    if curl -fs "http://127.0.0.1:$PORT/System/Info/Public" >/dev/null 2>&1; then break; fi
    sleep 2
  done
  node "$ROOT/scripts/test-server/setup.mjs" "http://127.0.0.1:$PORT" "$DIR"
}

down() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
}

case "${1:-up}" in
  up) up ;;
  down) down ;;
  reset) down; rm -rf "$DIR"; up ;;
  *) echo "usage: $0 up|down|reset" >&2; exit 2 ;;
esac
