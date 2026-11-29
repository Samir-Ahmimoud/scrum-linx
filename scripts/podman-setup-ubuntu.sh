#!/usr/bin/env bash
# Instala y configura Podman rootless en Ubuntu para scrum-linx.
set -euo pipefail

USER_NAME="${USER:-$(id -un)}"
for f in /etc/subuid /etc/subgid; do
  if ! grep -q "^${USER_NAME}:" "$f"; then
    echo "Falta ${USER_NAME} en $f. Ejecuta: sudo usermod --add-subuids 100000-165535 --add-subgids 100000-165535 ${USER_NAME}"
    exit 1
  fi
done

sudo apt-get update
sudo apt-get install -y podman podman-compose uidmap slirp4netns

if ! systemctl --user enable --now podman.socket; then
  echo "No se pudo habilitar podman.socket rootless para ${USER_NAME}." >&2
  exit 1
fi

if ! systemctl --user is-active --quiet podman.socket; then
  echo "podman.socket rootless no está activo para ${USER_NAME}." >&2
  exit 1
fi

PODMAN_SOCKET="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/podman/podman.sock"
if [ ! -S "$PODMAN_SOCKET" ]; then
  echo "No existe el socket rootless ${PODMAN_SOCKET}." >&2
  exit 1
fi

podman --version
podman compose version || podman-compose --version || true

echo "Listo. Siguiente: ./scripts/podman-portable.sh build && ./scripts/podman-portable.sh up"
