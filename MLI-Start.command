#!/bin/bash
# macOS와 Linux용 실행 파일입니다. Windows에서는 MLI-Start.cmd를 사용합니다.
# 사용법: ./MLI-Start.command [--no-open]
set -euo pipefail
cd "$(dirname "$0")"

port=8793
site="http://127.0.0.1:$port"
open_flag="--open"
if [ "${1:-}" = "--no-open" ]; then open_flag=""; fi

fail() {
  echo
  echo "실행하지 못했습니다. 위 오류와 README.md의 '처음 실행하기'를 확인해 주세요."
  if [ -t 0 ]; then read -r -p "Enter를 누르면 닫힙니다. " _ || true; fi
}
trap fail ERR

# Finder로 열면 셸 설정을 읽지 않아 Homebrew의 Node.js를 못 찾을 수 있습니다.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  echo "Node.js 24 이상이 필요합니다. https://nodejs.org 에서 설치한 뒤 다시 실행해 주세요."
  false
fi

if curl -fs --max-time 5 "$site/api/health" >/dev/null 2>&1; then
  echo "이미 실행 중인 서버를 사용합니다."
else
  for part in frontend backend; do
    if [ ! -d "$part/node_modules" ]; then npm --prefix "$part" ci; fi
  done

  member="${LOCALAPPDATA:-$HOME/.local/share}/MLI-website/member-v1.json"
  if [ ! -f "$member" ] && [ -t 0 ]; then
    echo "로그인 기능을 보려면 이 컴퓨터에서만 쓰는 회원 계정이 필요합니다."
    read -r -p "아이디 (건너뛰려면 Enter): " id
    if [ -n "$id" ]; then
      read -r -s -p "비밀번호 (화면에 표시되지 않습니다): " pass
      echo
      # printf는 셸 내장 명령이라 비밀번호가 프로세스 목록에 남지 않습니다.
      if ! printf '%s\n%s' "$id" "$pass" | node -e '
        const [username, password] = require("node:fs").readFileSync(0, "utf8").split("\n");
        process.stdout.write(JSON.stringify({ username, password }));
      ' | node backend/scripts/site-login.mjs 2>/dev/null; then
        echo "계정을 만들지 못했습니다. 아이디(admin 제외)와 비밀번호를 확인해 주세요. 로그인 없이 계속합니다."
      fi
      unset pass
    fi
  fi

  npm --prefix frontend run build
  (cd backend && node_modules/.bin/wrangler deploy --dry-run --outdir .build)
fi

echo "$site/ 를 엽니다. 서버를 켠 창은 그대로 두고, 끝낼 때 Ctrl+C를 누르세요."
cd backend
# Ctrl+C는 정상 종료로 봅니다.
stopped=false
trap 'stopped=true' INT
trap - ERR
if ! node scripts/website-demo.mjs "$port" --reuse $open_flag && [ "$stopped" = false ]; then
  fail
  exit 1
fi
