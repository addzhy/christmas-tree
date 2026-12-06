#!/bin/bash
# 双击本文件即可启动。关闭服务：在终端窗口按 Control + C。
cd "$(dirname "$0")" || exit 1
exec /usr/bin/env python3 serve.py --open
