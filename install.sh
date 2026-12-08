#!/usr/bin/env bash
# התקנת דף הפניות של ביזטק ליד n8n (מאחורי Traefik, עם https)
set -e
HOST=panel.69-62-111-25.sslip.io
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  read -s -p "בחרי סיסמה לכניסה לדף: " PW; echo
  read -s -p "הדביקי את הערך הסודי של X-Panel-Key (כמו בקרדנציאל ב-n8n): " HV; echo
  cat > .env <<ENV
PORT=3000
PANEL_PASSWORD=$PW
SESSION_SECRET=$(openssl rand -hex 32)
N8N_WEBHOOK_URL=https://n8n.srv1773719.hstgr.cloud/webhook/biztech-panel
N8N_HEADER_NAME=X-Panel-Key
N8N_HEADER_VALUE=$HV
ENV
  chmod 600 .env
  unset PW HV
fi

NET=$(docker inspect $(docker ps -q -f name=traefik | head -1) -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' | awk '{print $1}')
echo "רשת: $NET"

docker build -t biztech-panel .
docker rm -f biztech-panel 2>/dev/null || true
docker run -d --name biztech-panel --restart unless-stopped --env-file .env --network "$NET" \
  -l traefik.enable=true \
  -l "traefik.http.routers.panel.rule=Host(\`$HOST\`)" \
  -l traefik.http.routers.panel.entrypoints=web,websecure \
  -l traefik.http.routers.panel.tls=true \
  -l traefik.http.routers.panel.tls.certresolver=mytlschallenge \
  -l traefik.http.services.panel.loadbalancer.server.port=3000 \
  biztech-panel

sleep 3
docker logs biztech-panel
echo "מוכן. כתובת הדף: https://$HOST"
