"""
Core Twin Platform — 纯 API 服务

用法：
    python -m core                              # 默认端口 5000
    python -m core --port 8080                  # 指定端口
    python -m core --schema-dir ./my_schema     # 指定 schema 目录
    python -m core --db ./data/my.db            # 指定数据库路径
"""
from __future__ import annotations

from pathlib import Path

from flask import Flask, make_response, request


def create_core_app(
    db_path: str | None = None,
    schema_dirs: list[str] | None = None,
) -> Flask:
    """创建独立的 Core Twin 平台 API 应用"""
    core_root = Path(__file__).resolve().parent

    app = Flask(__name__, static_folder=None)

    # 默认数据库路径
    if db_path is None:
        db_path = str(core_root.parent / "data" / "twin.db")
    app.config["DATABASE_PATH"] = db_path

    # 注册核心平台（Twin API + DB）
    from core import register_core
    register_core(app, schema_dirs=schema_dirs or [])

    # CORS：允许独立前端跨域访问
    @app.before_request
    def handle_preflight():
        if request.method == "OPTIONS":
            resp = make_response()
            resp.headers["Access-Control-Allow-Origin"] = "*"
            resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
            resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
            return resp

    @app.after_request
    def add_cors(response):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
        return response

    return app
