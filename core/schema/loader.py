"""
Schema Loader - 加载和解析 Twin Schema

支持从多个目录加载 *_schema.yaml 并合并。
"""
from __future__ import annotations

import yaml
from collections import OrderedDict
from pathlib import Path
from typing import Dict, Any, List, Optional


class SchemaLoader:
    """Schema 加载器"""

    def __init__(self, schema_dirs: Optional[List[str]] = None):
        self.schema_dirs: List[Path] = [Path(d) for d in (schema_dirs or [])]
        self._schema: Optional[Dict[str, Any]] = None

    def add_schema_dir(self, path: str):
        """添加 schema 目录"""
        self.schema_dirs.append(Path(path))
        self._schema = None  # 清缓存

    def load(self) -> Dict[str, Any]:
        """加载并合并所有 schema 目录下的 *_schema.yaml"""
        if self._schema is not None:
            return self._schema

        class OrderedLoader(yaml.SafeLoader):
            pass

        def construct_mapping(loader, node):
            loader.flatten_mapping(node)
            return OrderedDict(loader.construct_pairs(node))

        OrderedLoader.add_constructor(
            yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG,
            construct_mapping,
        )

        merged_twins: Dict[str, Any] = OrderedDict()

        for schema_dir in self.schema_dirs:
            if not schema_dir.exists():
                continue
            for yaml_file in sorted(schema_dir.glob("*_schema.yaml")):
                with open(yaml_file, "r", encoding="utf-8") as f:
                    data = yaml.load(f, OrderedLoader)
                if data and "twins" in data:
                    merged_twins.update(data["twins"])

        self._schema = OrderedDict([("twins", merged_twins)])
        return self._schema

    def get_twin_schema(self, twin_name: str) -> Optional[Dict[str, Any]]:
        """获取指定 Twin 的 Schema"""
        schema = self.load()
        twins = schema.get("twins", {})
        return twins.get(twin_name)

    def list_entity_twins(self) -> Dict[str, Dict[str, Any]]:
        """列出所有 Entity Twin"""
        schema = self.load()
        twins = schema.get("twins", {})
        return {
            name: twin_def
            for name, twin_def in twins.items()
            if twin_def.get("type") == "entity"
        }

    def list_activity_twins(self) -> Dict[str, Dict[str, Any]]:
        """列出所有 Activity Twin"""
        schema = self.load()
        twins = schema.get("twins", {})
        return {
            name: twin_def
            for name, twin_def in twins.items()
            if twin_def.get("type") == "activity"
        }

    def get_all_twins(self) -> Dict[str, Dict[str, Any]]:
        """获取所有 Twin 定义"""
        schema = self.load()
        return schema.get("twins", {})


# ---- 全局单例 ----
_default_loader: Optional[SchemaLoader] = None


def set_default_loader(loader: SchemaLoader):
    """设置全局默认 SchemaLoader（由 register_core 调用）"""
    global _default_loader
    _default_loader = loader


def get_default_loader() -> SchemaLoader:
    """获取全局默认 SchemaLoader"""
    if _default_loader is None:
        raise RuntimeError("SchemaLoader 未初始化，请先调用 register_core()")
    return _default_loader
