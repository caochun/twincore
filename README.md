# Twin Platform

一个 **Schema Driven（Schema 驱动）** 的通用数据平台。写一份 YAML，自动获得数据库、REST API 和管理界面。

---

## 一、核心设计：Schema Driven Twin 平台

### 1.1 Schema Driven（Schema 驱动）

**核心思想**：系统的所有行为都基于外部 DSL（`*_schema.yaml`）定义的类型系统，而不是硬编码在 Python / HTML / SQL 中。

#### Schema 驱动的五个层次

1. **数据模型层**
   - Schema 决定数据库表结构（注册表 + 状态表）
   - 例如 `book`、`borrow_record` 对应不同的表组合

2. **数据访问层（DAO）**
   - `TwinDAO` 负责 Twin 注册表（entity / activity 实例）
   - `TwinStateDAO` 负责 Twin 状态表（历史版本 / 时间序列）

3. **业务逻辑层（Service）**
   - `TwinService`：完全通用的 Twin 业务接口
   - 只依赖 Schema，不依赖具体业务字段

4. **API 层（REST）**
   - 统一的 `/api/twins/<twin_name>` 接口
   - 不需要为每个业务类型写一套 CRUD

5. **用户界面层（SPA）**
   - 前端通过 `/api/schema` 获取 Twin 定义
   - JS 根据字段定义动态绘制表格、表单、详情

#### Schema 中定义了什么

- **Twin 类型**：`type: entity | activity`
- **字段**：类型、label、验证、存储方式（JSON / 外键 / 唯一键）
- **状态流模式**：`mode: versioned | time_series`
- **唯一键**：如 `[period]`（用于 time_series 的 time_key 识别）
- **关联关系**：Activity Twin 的 `related_entities`

**Schema 一改：**

- 表结构自动重建（`init_db`）
- DAO、Service、API 自动适配
- 前端 UI 自动感知（字段新增/删除、label、枚举等）

---

### 1.2 Twin（数字孪生）模型

Twin 把"实体"和"活动"统一抽象，统一用一套 DAO / Service / API / UI。

#### Entity Twin（实体孪生）

代表静态或相对稳定的对象，例如：`book`（图书）、`reader`（读者）。

**存储结构：**

- 注册表：如 `books`，只存 `id`
- 状态表：如 `book_history`，存 `twin_id + version/time_key + data(JSON)`

#### Activity Twin（活动孪生）

代表"行为 / 关系 / 事件"，例如：`borrow_record`（借阅记录）、`book_inventory`（库存记录）。

**存储结构：**

- 注册表：如 `borrow_record_activities`，存 `id` + `book_id` + `reader_id` 等外键
- 状态表：如 `borrow_record_history`，存 `twin_id + version/time_key + data(JSON)`（只存业务属性，不存外键）

Activity Twin 通过 `related_entities` 描述与 Entity Twin 的关系。`related_entities` 字段（`book_id`、`reader_id` 等）**只在注册表中存一份**，状态表只保存业务属性。

---

### 1.3 状态流（State Stream）

每个 Twin 都有自己的状态流，记录完整历史：

#### 版本化状态流（Versioned）

- 键：`(twin_id, version)`
- 特点：append-only，每次变更生成新版本
- 场景：基本信息变更、关系状态变更

```yaml
book:
  state_stream:
    mode: versioned
```

更新 `book` 时，旧版本保留不变，新版本追加。通过 `GET /api/twins/book/1` 可看到完整版本历史。

#### 时间序列状态流（Time-Series）

- 键：`(twin_id, time_key)`
- 特点：同一 `time_key` 覆盖更新，不追加版本
- 场景：按周期记录的数据（月度库存、月度报表等）

```yaml
book_inventory:
  state_stream:
    mode: time_series
  unique_key: [period]
  fields:
    period: { type: string, storage: unique_key }  # ← 平台自动识别为 time_key
```

`storage: unique_key` 标记的字段会被自动提取为 `time_key`。

---

### 1.4 核心组件

#### SchemaLoader（`core/schema/loader.py`）

- 支持从**多个目录**加载 `*_schema.yaml` 并合并
- 解析为 `TwinSchema / FieldDefinition` 对象
- 提供查询：`get_twin_schema(name)` / `list_entity_twins()` / `list_activity_twins()`
- 全局单例模式：`set_default_loader()` / `get_default_loader()`

#### TwinDAO（`core/daos/twins/twin_dao.py`）

- 创建 Entity Twin：在注册表插入一条记录，返回 `id`
- 创建 Activity Twin：在注册表插入记录并写入关联的 entity id
- 查询 Twin 是否存在、获取注册信息

#### TwinStateDAO（`core/daos/twins/state_dao.py`）

- `append(twin_name, twin_id, data, time_key=None)` — 自动根据 `mode` 选择 version / time_key
- `get_latest(twin_name, twin_id)` — 获取最新状态
- `list_states(twin_name, twin_id)` — 获取完整历史
- `query_latest_states_with_enrich(...)` — 对 Activity Twin 做 **JOIN enrich**：
  - 根据 `related_entities` JOIN 对应 Entity 的注册表和状态表
  - 返回字段形如：`book_title`、`reader_name`

#### TwinService（`core/services/twin_service.py`）

完全通用的 Service 层，不写任何业务 if/else，全靠 Schema：

- `list_twins(twin_name, filters=None, enrich=None)`
- `get_twin(twin_name, twin_id)`
- `create_twin(twin_name, data)`
- `update_twin(twin_name, twin_id, data)`
- `delete_twin(twin_name, twin_id)`
- `_apply_auto_fields(...)` — 根据 `auto: date/timestamp` 自动补充字段

#### Twin API（`core/twin_api.py`）

统一的 REST API + Schema 查询：

| 端点 | 说明 |
|------|------|
| `GET /api/schema` | 列出所有 Twin 摘要 |
| `GET /api/schema/<name>` | 获取完整 Schema 定义 |
| `GET /api/twins/<name>` | 列表（支持字段过滤 + enrich） |
| `GET /api/twins/<name>/<id>` | 详情（含完整版本历史） |
| `POST /api/twins/<name>` | 创建 |
| `PUT /api/twins/<name>/<id>` | 更新（追加新状态） |
| `DELETE /api/twins/<name>/<id>` | 删除（含所有历史） |

---

## 二、示例：图书馆管理

当前 `core/schema/example_schema.yaml` 定义了一个图书馆场景，展示两种 Twin 类型和两种状态流模式：

### Entity Twins

**`book`**（图书）— versioned

```yaml
book:
  label: "图书"
  type: entity
  state_stream:
    mode: versioned
  fields:
    title:  { label: "书名", type: string, required: true }
    author: { label: "作者", type: string }
    isbn:   { label: "ISBN", type: string }
    price:  { label: "价格", type: decimal }
    status:
      label: "状态"
      type: enum
      options:
        - { value: available, label: "可借" }
        - { value: borrowed, label: "已借出" }
        - { value: reserved, label: "已预约" }
```

**`reader`**（读者）— versioned

```yaml
reader:
  label: "读者"
  type: entity
  state_stream:
    mode: versioned
  fields:
    name:       { label: "姓名", type: string, required: true }
    phone:      { label: "电话", type: string }
    membership: { label: "会员等级", type: enum, options: [...] }
```

### Activity Twins

**`borrow_record`**（借阅记录）— versioned，关联 book + reader

```yaml
borrow_record:
  label: "借阅记录"
  type: activity
  related_entities:
    - { entity: book, key: book_id, label: "图书" }
    - { entity: reader, key: reader_id, label: "读者" }
  state_stream:
    mode: versioned
  fields:
    borrow_date: { label: "借出日期", type: date, required: true }
    return_date: { label: "归还日期", type: date }
    note:        { label: "备注", type: string }
```

**`book_inventory`**（库存记录）— time_series，关联 book

```yaml
book_inventory:
  label: "库存记录"
  type: activity
  related_entities:
    - { entity: book, key: book_id, label: "图书" }
  state_stream:
    mode: time_series
  unique_key: [period]
  fields:
    period:   { label: "月份", type: string, required: true, storage: unique_key }
    stock:    { label: "库存数量", type: number }
    location: { label: "存放位置", type: string }
```

### API 使用示例

```bash
# 创建图书
curl -X POST /api/twins/book \
  -d '{"title":"三体","author":"刘慈欣","price":23.0,"status":"available"}'

# 创建借阅记录（Activity，需要带关联 ID）
curl -X POST /api/twins/borrow_record \
  -d '{"book_id":1,"reader_id":1,"borrow_date":"2026-03-16","note":"首次借阅"}'

# 更新图书状态（追加 v2，v1 保留）
curl -X PUT /api/twins/book/1 \
  -d '{"title":"三体","author":"刘慈欣","price":25.0,"status":"borrowed"}'

# 查询借阅记录，enrich 关联的图书和读者信息
curl /api/twins/borrow_record?enrich=true

# 查看图书详情（含完整版本历史）
curl /api/twins/book/1
```

---

## 三、项目结构

```
core/                          # 后端：纯 API 服务（前后端分离）
├── __init__.py                # register_core(app, schema_dirs)
├── __main__.py                # python -m core 入口
├── app.py                     # Flask 应用工厂 + CORS
├── twin_api.py                # 统一 REST API + Schema 查询
├── api_utils.py               # 标准响应 + get_twin_service
├── db.py                      # 根据 Schema 自动建表
├── schema/
│   ├── loader.py              # SchemaLoader（支持多目录合并）
│   ├── models.py              # TwinSchema / FieldDefinition 数据结构
│   └── example_schema.yaml    # 示例：图书馆
├── models/twins/
│   ├── base.py                # Twin 基类
│   ├── entity.py              # Entity Twin
│   ├── activity.py            # Activity Twin
│   └── state.py               # Twin State（状态记录）
├── daos/
│   ├── base_dao.py            # BaseDAO
│   └── twins/
│       ├── twin_dao.py        # TwinDAO
│       └── state_dao.py       # TwinStateDAO
└── services/
    └── twin_service.py        # 通用 TwinService

web/                           # 前端：独立 SPA（纯静态）
├── __main__.py                # python -m web 入口
├── index.html                 # 单页应用入口
└── static/app.js              # Hash 路由 + 渲染 + API 调用
```

前后端完全分离：`core` 是纯 JSON API，`web` 是纯静态文件，通过可配置的 API URL 连接。

---

## 四、快速开始

```bash
# 安装依赖
pip install flask pyyaml

# 启动后端 API（指定 schema 目录）
python -m core --port 5003 --schema-dir core/schema

# 启动前端（另一个终端）
python -m web --port 3000
```

打开 http://127.0.0.1:3000，底栏 API URL 设为 `http://127.0.0.1:5003/api`。

---

## 五、开发新业务

只需 3 步：

1. **写 YAML** — 在任意目录创建 `*_schema.yaml`，定义 Entity / Activity Twin
2. **启动** — `python -m core --schema-dir your/schema/dir`，表结构自动创建，API 即刻可用
3. **（可选）前端** — `web/` 自动识别所有 Twin，提供浏览和 CRUD 界面

如需复杂业务逻辑（如工资计算、审批流），在 `core` 之上编写独立业务模块，通过 `register_core(app, schema_dirs)` 嵌入自己的 Flask 应用：

```python
from flask import Flask
from core import register_core

app = Flask(__name__)
app.config["DATABASE_PATH"] = "data/my.db"
register_core(app, schema_dirs=["my_app/schema"])

# 注册自己的业务蓝图...
app.register_blueprint(my_business_bp)
```

---

## 六、技术栈

- **Python 3.9+** / **Flask**
- **SQLite + JSON1 扩展**
- **PyYAML**
- **Tailwind CSS**（前端 CDN）
