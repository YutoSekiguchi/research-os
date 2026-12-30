#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="$HOME/.nodebrew/current/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null;then
  echo "Node.js 22.13以上が必要です。";exit 1
fi
exec node local-server.js --open
