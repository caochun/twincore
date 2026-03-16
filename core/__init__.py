"""
Core Twin Platform — 通用 Schema 驱动的 Twin 平台

供业务应用（hrms、crm 等）复用。
"""
from __future__ import annotations


def register_core(app, schema_dirs=None):
    """注册核心平台：Twin API + DB 初始化"""
    from core.db import DatabaseInitializer
    from core.schema.loader import SchemaLoader, set_default_loader
    from core.twin_api import twin_api_bp

    # 初始化 SchemaLoader（合并所有 schema 目录）
    loader = SchemaLoader(schema_dirs=schema_dirs or [])
    set_default_loader(loader)
    app.config["SCHEMA_LOADER"] = loader

    # 初始化数据库
    db_path = str(app.config["DATABASE_PATH"])
    initializer = DatabaseInitializer(db_path)
    initializer.schema_loader = loader
    initializer.init_database()

    # 注册 Twin API 蓝图
    app.register_blueprint(twin_api_bp, url_prefix="/api")
