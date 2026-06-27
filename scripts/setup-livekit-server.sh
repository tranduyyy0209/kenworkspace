#!/bin/bash
# Setup LiveKit self-hosted server on Ubuntu 22.04 (Oracle Cloud ARM)
# Usage: bash setup-livekit-server.sh <your-domain> <lk-api-key> <lk-api-secret>
# Example: bash setup-livekit-server.sh kenlivekit.duckdns.org mykey mysecret

set -e

DOMAIN="${1:?Usage: $0 <domain> <api-key> <api-secret>}"
API_KEY="${2:?Missing api-key}"
API_SECRET="${3:?Missing api-secret}"

echo "==> Installing LiveKit server..."
curl -sSL https://get.livekit.io | bash

echo "==> Creating LiveKit config..."
mkdir -p /etc/livekit
cat > /etc/livekit/config.yaml <<EOF
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 60000
  use_external_ip: true
keys:
  ${API_KEY}: ${API_SECRET}
logging:
  level: info
EOF

echo "==> Creating systemd service for LiveKit..."
cat > /etc/systemd/system/livekit.service <<EOF
[Unit]
Description=LiveKit Server
After=network.target

[Service]
ExecStart=/usr/local/bin/livekit-server --config /etc/livekit/config.yaml
Restart=always
RestartSec=5
User=root

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable livekit
systemctl start livekit

echo "==> Installing Caddy (auto SSL)..."
apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y caddy

echo "==> Configuring Caddy reverse proxy with auto SSL..."
cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
    reverse_proxy localhost:7880
}
EOF

systemctl restart caddy

echo "==> Opening firewall ports..."
# Oracle Cloud: also open in OCI Security List (port 80, 443, 7880-7882, 50000-60000 UDP)
iptables -I INPUT -p tcp --dport 80 -j ACCEPT
iptables -I INPUT -p tcp --dport 443 -j ACCEPT
iptables -I INPUT -p tcp --dport 7880 -j ACCEPT
iptables -I INPUT -p tcp --dport 7881 -j ACCEPT
iptables -I INPUT -p udp --dport 50000:60000 -j ACCEPT
# Persist iptables
apt-get install -y iptables-persistent
netfilter-persistent save

echo ""
echo "======================================"
echo "DONE! LiveKit is running."
echo ""
echo "WSS URL:    wss://${DOMAIN}"
echo "API Key:    ${API_KEY}"
echo "API Secret: ${API_SECRET}"
echo ""
echo "Add to your .env:"
echo "  NEXT_PUBLIC_LIVEKIT_URL=wss://${DOMAIN}"
echo "  LIVEKIT_API_KEY=${API_KEY}"
echo "  LIVEKIT_API_SECRET=${API_SECRET}"
echo ""
echo "NOTE: On Oracle Cloud, also open ports in:"
echo "  OCI Console → VCN → Security List → Ingress Rules"
echo "  TCP: 80, 443, 7880, 7881"
echo "  UDP: 50000-60000"
echo "======================================"
