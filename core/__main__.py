"""
python -m core 入口
"""
import argparse
import os


def main():
    parser = argparse.ArgumentParser(description="Core Twin Platform")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 5000)))
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--db", default=None, help="SQLite 数据库路径")
    parser.add_argument(
        "--schema-dir", action="append", dest="schema_dirs", default=[],
        help="Schema YAML 目录（可多次指定）",
    )
    args = parser.parse_args()

    from core.app import create_core_app
    app = create_core_app(db_path=args.db, schema_dirs=args.schema_dirs)
    app.run(host=args.host, port=args.port, debug=True)


if __name__ == "__main__":
    main()
