#!/usr/bin/env python3
"""
本地静态服务器 —— 只依赖 Python 标准库，不需要 npm install。

为什么不能直接双击 index.html：
  * 项目用 ES Modules，file:// 下会被 CORS 拦掉；
  * 摄像头只在「安全上下文」可用，http://localhost 算安全，file:// 不算。

用法：
    python3 serve.py            # 起服务，不自动开浏览器
    python3 serve.py --open     # 起服务并打开浏览器（启动脚本用这个）
    python3 serve.py --port 8080
"""

import argparse
import mimetypes
import os
import socket
import subprocess
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

# SimpleHTTPRequestHandler 在 Python 3.9 里不认识这些扩展名，
# 其中 .wasm 的 MIME 错了会让 MediaPipe 的流式编译失败。
for ext, mime in {
    ".wasm": "application/wasm",
    ".mjs": "text/javascript",
    ".js": "text/javascript",
    ".task": "application/octet-stream",
    ".woff2": "font/woff2",
    ".json": "application/json",
}.items():
    mimetypes.add_type(mime, ext)

ROOT = os.path.dirname(os.path.abspath(__file__))


import base64
import json
import secrets

CODES_FILE = os.path.join(ROOT, "codes.json")
_codes_lock = threading.Lock()


def _load_codes():
    if not os.path.exists(CODES_FILE):
        return {}
    with open(CODES_FILE, "r", encoding="utf-8") as fp:
        return json.load(fp)


def _save_codes(data):
    with open(CODES_FILE, "w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False, indent=2)
        fp.write("\n")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        # 本地开发：改完代码刷新就能看到，不会被浏览器缓存坑。
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/api/local-gift":
            self.send_error(404, "Not found")
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 50 * 1024 * 1024:
                raise ValueError("请求体大小异常")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            cfg = payload.get("config")
            files = payload.get("files") or []
            raw_code = str(payload.get("code") or "").strip().upper()
            if not isinstance(cfg, dict) or not files or len(files) > 12:
                raise ValueError("缺少加密照片数据")

            # 卡密校验与使用次数扣减（加锁防并发刷单）
            with _codes_lock:
                codes = _load_codes()
                if not raw_code or raw_code not in codes:
                    self._send_json(403, {"error": "兑换码无效或未填写，请联系店主获取专属兑换码"})
                    return
                entry = codes[raw_code]
                max_uses = int(entry.get("maxUses", 1))
                used = int(entry.get("used", 0))
                if used >= max_uses:
                    self._send_json(403, {"error": f"该兑换码已用完（限用 {max_uses} 次），如需再制作请联系店主"})
                    return

                gift_id = "g-" + secrets.token_hex(4)
                gift_dir = os.path.join(ROOT, "gifts", gift_id)
                photos_dir = os.path.join(gift_dir, "photos")
                os.makedirs(photos_dir, exist_ok=True)

                for item in files:
                    name = str(item.get("name", ""))
                    if not (len(name) == 6 and name[:2].isdigit() and name.endswith(".enc")):
                        raise ValueError("非法密文文件名")
                    raw = base64.b64decode(item["base64"])
                    with open(os.path.join(photos_dir, name), "wb") as fp:
                        fp.write(raw)

                with open(os.path.join(gift_dir, "config.json"), "w", encoding="utf-8") as fp:
                    json.dump(cfg, fp, ensure_ascii=False, indent=2)
                    fp.write("\n")

                entry["used"] = used + 1
                entry.setdefault("giftIds", []).append(gift_id)
                _save_codes(codes)
                remaining = max(0, max_uses - entry["used"])

            self._send_json(200, {"ok": True, "giftId": gift_id, "remainingUses": remaining})
        except Exception as exc:
            self._send_json(400, {"error": str(exc)})

    def log_message(self, fmt, *args):
        # 只打印出错的请求，正常加载不刷屏。
        try:
            status = int(args[1])
        except (IndexError, TypeError, ValueError):
            return
        if status >= 400:
            sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))


def find_port(start, tries=20):
    """从 start 开始找一个空闲端口；被占用（比如上次的服务器没关）就往后挪。"""
    for port in range(start, start + tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", port))
            except OSError:
                continue
            return port
    raise RuntimeError("端口 %d-%d 都被占用了，请用 --port 指定一个空闲端口" % (start, start + tries - 1))


def open_browser(url):
    chrome = "/Applications/Google Chrome.app"
    try:
        if sys.platform == "darwin" and os.path.exists(chrome):
            subprocess.Popen(["open", "-a", "Google Chrome", url])
        else:
            webbrowser.open(url)
    except OSError as exc:
        sys.stderr.write("自动打开浏览器失败：%s\n请手动访问 %s\n" % (exc, url))


def main():
    parser = argparse.ArgumentParser(description="Grand Luxury Tree 本地服务器")
    parser.add_argument("--port", type=int, default=8000, help="起始端口，默认 8000")
    parser.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    args = parser.parse_args()

    port = find_port(args.port)
    # 用 127.0.0.1 而不是 localhost：部分 macOS 浏览器会先把 localhost 解析到 ::1，
    # 而这里只监听 IPv4，等它回退可能白屏。
    url = "http://127.0.0.1:%d/" % port

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True

    print("")
    print("  🎄  Grand Luxury Tree 已启动")
    print("  ─────────────────────────────────")
    print("  地址：%s" % url)
    print("  目录：%s" % ROOT)
    print("")
    print("  摄像头需要在浏览器弹窗里点「允许」。")
    print("  停止服务：在这个终端窗口按 Control + C")
    print("")

    if args.open:
        threading.Timer(0.6, open_browser, args=(url,)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  已停止。下次运行：python3 serve.py --open\n")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
