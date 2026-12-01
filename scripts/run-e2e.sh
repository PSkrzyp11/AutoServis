set -eu

cd "$(dirname "$0")/.."

compose() {
  docker compose -f docker-compose.yml -f docker-compose.e2e.yml "$@"
}

cleanup() {
  compose down --volumes --remove-orphans
}

trap cleanup EXIT

compose build
compose up --detach --wait frontend worker mailpit
compose run --rm e2e "$@"
