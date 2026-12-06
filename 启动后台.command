#!/bin/bash
# 双击打开「圣诞树定制后台」。关闭：在终端窗口按 Control + C。
cd "$(dirname "$0")" || exit 1

NODE="/usr/local/bin/node"
if [ ! -x "$NODE" ]; then
    NODE="$(command -v node)"
fi
if [ -z "$NODE" ]; then
    echo "没有找到 Node.js，请先安装 Node.js 后再试。"
    read -r -p "按回车关闭…"
    exit 1
fi

exec "$NODE" admin/server.mjs
