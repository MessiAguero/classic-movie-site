#!/usr/bin/env bash
#
# 定位可用的 node/npm 目录并前置到 PATH。
#
# 背景：launchd 环境 PATH 很精简，历史上曾硬编码 ~/.hermes/node/bin，
# 该目录被移除后 ~/.local/bin 下的符号链接全部断链，三个定时任务
# 连续报 exit 127（npm: command not found），每日更新停更多日。
#
# 本函数按候选顺序寻找同时存在可执行 node 与 npm 的目录；[ -x ] 会
# 跟随符号链接，断链自然被判为不可用，从而自动跳过。以后 node 迁移、
# 升级或新增安装位置时只需在候选列表里加一行，无需改动各任务脚本。
#
# 用法：
#   source "$(cd "$(dirname "$0")" && pwd)/lib/node-env.sh"
#   classicmovie_export_node_path   # 找到则 export PATH 并返回 0
#
classicmovie_export_node_path() {
  local candidates=(
    "${CLASSICMOVIE_NODE_DIR:-}"
    "/Users/admin/.local/bin"
    /Users/admin/.workbuddy/binaries/node/platforms/*/versions/*/bin
    "/Users/admin/.hermes/node/bin"
    "/opt/homebrew/bin"
    "/usr/local/bin"
  )
  local dir
  for dir in "${candidates[@]}"; do
    [ -n "$dir" ] || continue
    # shellcheck disable=SC2086  # 允许通配符展开为多个候选目录
    if compgen -G "$dir" >/dev/null; then
      for dir in $dir; do
        if [ -x "$dir/node" ] && [ -x "$dir/npm" ]; then
          export PATH="$dir:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
          return 0
        fi
      done
    fi
  done
  echo "!! classicmovie_export_node_path：找不到可用的 node/npm" >&2
  return 1
}
