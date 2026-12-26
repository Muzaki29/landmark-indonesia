#!/usr/bin/env bash
# Publish rekayasa-bts/dist to the VPS. Older releases stay, so undoing one is
#   ssh syahdulab 'sudo ln -sfn releases/<id> /var/www/rekayasa-bts/current'
set -euo pipefail
cd "$(dirname "$0")/.."
test -f dist/index.html
id=$(date +%Y%m%d-%H%M%S)
find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.bin' -o -name '*.json' -o -name '*.svg' -o -name '*.html' \) -exec gzip -9 -k -f {} \;
tar -C dist -cf - . | ssh -o BatchMode=yes syahdulab "set -e
  dir=/var/www/rekayasa-bts/releases/$id
  sudo mkdir -p \$dir
  sudo tar -C \$dir --no-same-owner -xf -
  sudo chmod -R a+rX \$dir
  sudo ln -sfn releases/$id /var/www/rekayasa-bts/current
  du -sh \$dir"
echo "terpasang: $id"
