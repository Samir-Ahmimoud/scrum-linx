#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
IMAGE_NAME="${SCRUM_LINX_IMAGE:-localhost/scrum-linx:latest}"
DEFAULT_ARCHIVE="${ROOT_DIR}/scrum-linx-portable.tar"

require_podman() {
  if ! command -v podman >/dev/null 2>&1; then
    echo "Error: 'podman' CLI no está instalado en este equipo." >&2
    exit 1
  fi
}

run_compose() {
  if podman compose version >/dev/null 2>&1; then
    podman compose -f "${ROOT_DIR}/compose.yaml" "$@"
  elif command -v podman-compose >/dev/null 2>&1; then
    podman-compose -f "${ROOT_DIR}/compose.yaml" "$@"
  else
    echo "Error: ni 'podman compose' ni 'podman-compose' están disponibles." >&2
    exit 1
  fi
}

usage() {
  cat <<EOF
Uso: $(basename "$0") <comando> [argumentos]

Comandos disponibles:
  build                 Construye la imagen rootless (${IMAGE_NAME}) desde Containerfile
  up [--bundled-ollama] Levanta scrum-linx en modo detached (puerto 3000, ./data:/app/data:Z)
  down                  Detiene y elimina los contenedores del compose
  export [archivo.tar]  Exporta la imagen a un archivo .tar portable (por defecto: scrum-linx-portable.tar)
  import [archivo.tar]  Carga una imagen exportada desde .tar en el almacén local de Podman
EOF
}

cmd="${1:-}"
shift || true

case "${cmd}" in
  build)
    require_podman
    echo "[podman-portable] Construyendo imagen ${IMAGE_NAME}..."
    podman build -f "${ROOT_DIR}/Containerfile" -t "${IMAGE_NAME}" "${ROOT_DIR}"
    ;;
  up)
    require_podman
    mkdir -p "${ROOT_DIR}/data"
    if [[ "${1:-}" == "--bundled-ollama" ]]; then
      echo "[podman-portable] Levantando scrum-linx + Ollama integrado..."
      run_compose --profile bundled-ollama up -d --build
    else
      echo "[podman-portable] Levantando scrum-linx conectado a Ollama del host..."
      run_compose up -d --build
    fi
    ;;
  down)
    require_podman
    echo "[podman-portable] Deteniendo servicios..."
    run_compose down
    ;;
  export)
    require_podman
    archive="${1:-${DEFAULT_ARCHIVE}}"
    if ! podman image exists "${IMAGE_NAME}"; then
      echo "[podman-portable] Imagen ${IMAGE_NAME} no existe localmente; construyendo primero..."
      podman build -f "${ROOT_DIR}/Containerfile" -t "${IMAGE_NAME}" "${ROOT_DIR}"
    fi
    echo "[podman-portable] Exportando ${IMAGE_NAME} a ${archive}..."
    podman save -o "${archive}" "${IMAGE_NAME}"
    echo "[podman-portable] Listo. Para migrar de dispositivo, copia '${archive}' y la carpeta './data/'."
    ;;
  import)
    require_podman
    archive="${1:-${DEFAULT_ARCHIVE}}"
    if [[ ! -f "${archive}" ]]; then
      echo "Error: archivo no encontrado: ${archive}" >&2
      exit 1
    fi
    echo "[podman-portable] Importando imagen desde ${archive}..."
    podman load -i "${archive}"
    ;;
  *)
    usage
    exit 1
    ;;
esac
