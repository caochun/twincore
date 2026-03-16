"""
python -m web — 启动 Twin Platform 前端

纯静态文件服务，通过 API URL 连接 core 后端。
"""
import argparse
import os
from pathlib import Path
from http.server import HTTPServer, SimpleHTTPRequestHandler


def main():
    parser = argparse.ArgumentParser(description="Twin Platform Frontend")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 3000)))
    parser.add_argument("--host", default="0.0.0.0")
    args = parser.parse_args()

    web_dir = Path(__file__).resolve().parent
    os.chdir(web_dir)

    handler = SimpleHTTPRequestHandler
    server = HTTPServer((args.host, args.port), handler)
    print(f"Twin Platform Frontend running at http://127.0.0.1:{args.port}")
    print(f"Serving files from {web_dir}")
    print(f"Press Ctrl+C to stop")
    server.serve_forever()


if __name__ == "__main__":
    main()
