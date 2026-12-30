#!/usr/bin/env bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo "Run as root"; exit 1; }
cd "$(dirname "$0")/.."
command -v podman >/dev/null || dnf --disablerepo="*" --enablerepo=ol9_baseos_latest --enablerepo=ol9_appstream --setopt=install_weak_deps=False install -y podman openssl
state=/var/lib/trafo-fsp
[[ ! -e "$state" ]] || { echo "Deployment state already exists; inspect it before upgrading"; exit 1; }
for name in tfsp-oci-db tfsp-oci-api tfsp-oci-caddy; do
  if podman container exists "$name"; then echo "Container $name already exists"; exit 1; fi
done
umask 077
mkdir -p "$state"
dbpass=$(openssl rand -hex 32)
runpass=$(openssl rand -hex 32)
printf 'POSTGRES_PASSWORD=%s\nPOSTGRES_DB=transformer_fsp\n' "$dbpass" > "$state/db.env"
printf 'DATABASE_URL=postgresql+psycopg://postgres:%s@tfsp-oci-db:5432/transformer_fsp\n' "$dbpass" > "$state/migrate.env"
printf 'DATABASE_URL=postgresql+psycopg://transformer_runtime:%s@tfsp-oci-db:5432/transformer_fsp\nAPP_ENV=production\nFRONTEND_ORIGINS=https://trans-fsp.netlify.app\nUPLOAD_DIR=/app/data/attachments\n' "$runpass" > "$state/api.env"
podman build -f backend/Containerfile -t localhost/tfsp-oci-api .
podman pull docker.io/library/postgres:16-alpine
podman pull docker.io/library/caddy:2
podman network create tfsp-oci
podman run -d --name tfsp-oci-db --restart=always --network tfsp-oci --env-file "$state/db.env" -v tfsp-oci-db:/var/lib/postgresql/data docker.io/library/postgres:16-alpine
for i in {1..60}; do
  if podman exec tfsp-oci-db pg_isready -U postgres -d transformer_fsp >/dev/null 2>&1; then break; fi
  sleep 2
done
podman exec tfsp-oci-db pg_isready -U postgres -d transformer_fsp >/dev/null
podman run --rm --network tfsp-oci --env-file "$state/migrate.env" localhost/tfsp-oci-api alembic upgrade head
podman exec -i tfsp-oci-db psql -v ON_ERROR_STOP=1 -U postgres -d transformer_fsp <<SQL
CREATE ROLE transformer_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '$runpass';
GRANT CONNECT ON DATABASE transformer_fsp TO transformer_runtime;
GRANT USAGE ON SCHEMA public TO transformer_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO transformer_runtime;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO transformer_runtime;
SQL
podman run -d --name tfsp-oci-api --restart=always --network tfsp-oci --env-file "$state/api.env" -v tfsp-oci-files:/app/data/attachments localhost/tfsp-oci-api
podman run -d --name tfsp-oci-caddy --restart=always --network tfsp-oci -p 80:80 -p 443:443 -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro,Z" -v tfsp-oci-caddy-data:/data -v tfsp-oci-caddy-config:/config docker.io/library/caddy:2
systemctl enable podman-restart.service
echo "Deployment started. Bootstrap the administrator securely, then verify HTTPS."
