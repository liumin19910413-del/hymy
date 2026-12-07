#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/www/wwwroot/hymy}"
APP_SERVICE="${APP_SERVICE:-hengyi-groupbuy-board.service}"
PUSH_SERVICE="${PUSH_SERVICE:-hengyi-binding-push.service}"
PUSH_TIMER="${PUSH_TIMER:-hengyi-binding-push.timer}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "请在阿里云服务器上用 root 或 sudo 执行：sudo bash scripts/install-systemd.sh" >&2
  exit 1
fi

if [[ ! -f "$PROJECT_DIR/.env" ]]; then
  echo "缺少 $PROJECT_DIR/.env，请先复制 .env.example 并填写真实配置。" >&2
  exit 1
fi

mkdir -p "$PROJECT_DIR/.npm-cache" "$PROJECT_DIR/logs"
NODE_BIN_DIR="${NODE_BIN_DIR:-/www/server/nvm/versions/node/v22.20.0/bin}"
NPM_BIN="${NPM_BIN:-$NODE_BIN_DIR/npm}"

if [[ ! -x "$NPM_BIN" ]]; then
  echo "未找到可执行的 npm：$NPM_BIN" >&2
  exit 1
fi

echo "安装依赖并构建 TypeScript/Vue 生产版本..."
cd "$PROJECT_DIR"
NPM_CONFIG_CACHE="$PROJECT_DIR/.npm-cache" "$NPM_BIN" ci
NPM_CONFIG_CACHE="$PROJECT_DIR/.npm-cache" "$NPM_BIN" run build
NPM_CONFIG_CACHE="$PROJECT_DIR/.npm-cache" "$NPM_BIN" prune --omit=dev

cp "$PROJECT_DIR/deploy/$APP_SERVICE" "/etc/systemd/system/$APP_SERVICE"
cp "$PROJECT_DIR/deploy/$PUSH_SERVICE" "/etc/systemd/system/$PUSH_SERVICE"
cp "$PROJECT_DIR/deploy/$PUSH_TIMER" "/etc/systemd/system/$PUSH_TIMER"

systemctl daemon-reload
systemctl enable --now "$APP_SERVICE"
systemctl enable --now "$PUSH_TIMER"

echo "已启用看板服务：$APP_SERVICE"
echo "已启用定时推送：$PUSH_TIMER"
echo
systemctl --no-pager status "$APP_SERVICE" || true
echo
systemctl list-timers --all "$PUSH_TIMER" || true
