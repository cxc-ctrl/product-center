# 产品中心操作手册

## 本地启动和测试

使用 Python 3.10 或更高版本、Node.js 20 或更高版本。以下为 PowerShell 示例。先进入产品中心根目录，在新的终端中设置环境。测试数据放在已忽略的独立目录内，使用合成商品。

```powershell
$env:PRODUCT_CENTER_DATA = Join-Path (Get-Location).Path ("_qa/run-" + [guid]::NewGuid().ToString("N"))
$env:PRODUCT_CENTER_WAREHOUSE_URL = "http://127.0.0.1:1"
$env:PRODUCT_CENTER_PUBLIC_URL = "http://127.0.0.1:8002"
$env:WAREHOUSE_SYNC_TOKEN = ""
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
node --test tests/selected-sku.test.cjs
git diff --check
.\.venv\Scripts\python.exe app.py --host 127.0.0.1 --port 8002
```

本机回环地址默认可免鉴权编辑。验证访客权限时，先停止上面的进程，保留同一测试目录，执行以下命令。在普通窗口登录，在隐私窗口检查只读行为。

```powershell
.\.venv\Scripts\python.exe app.py --set-password
$env:PRODUCT_CENTER_REQUIRE_AUTH = "1"
.\.venv\Scripts\python.exe app.py --host 127.0.0.1 --port 8002
```

仓库地址刻意指向本机不可用端口，可验证连接失败时的提示。成功路径应改接隔离仓库或模拟服务。不要省略该变量，默认地址可能连到实际仓库。环境变量要在导入模块前设置。

交接时 Python 两项测试验证跨批次完成后再核算成本、版本变化中止核算。Node 两项测试验证选中范围、重生成保留、空白与零价、无效修改不部分生效。四项通过。浏览器和真实跨端写入不在这四项的覆盖范围内。

## 数据与代码入口

|环节|从哪里读|检查重点|
|---|---|---|
|进程与数据|`app.py`|线程 HTTP 服务、SQLite WAL、`products.payload` 中的 `variants`、`revision`、`skus` 唯一索引、`events` 变更记录|
|编辑器|`static/app.js`、`static/batch-model.js`、`static/variant-tools.js`|区分当前排序与原始行、已选集合、人工覆盖、撤销、保存后重新加载|
|权限|`public_access.py`、`static/public-access.js`、`app.py`|访客白名单包括商品、规则、分类、场景、异常、图片和允许的导出。写入必须由后端判断|
|成本|`product_requirements.py`、`printing_costs.py`、`shared_rules.py`|检查行级方式、材料、工艺、手动与自动来源、整份与每单位换算|
|图片|`image_processing.py`、`warehouse_media.py`|输入上限 15 MiB、4800 万像素。验证压缩、缩略图和仓库取图，勿把带授权的链接写入日志|
|导入与导出|`metadata_import.py`、`static/rule-export.js`|V5 模板与示例在 `static/`。按码更新使用 `X-Import-Mode` 值 `upsert`，先走 `/api/import/preview` 再走 `/api/import/commit`。检查冲突和预览依据|
|同步|`static/saved-sync.js`、`warehouse_sync.py`、`static/sync-status.js`|区分保存、推送批次、实物成本、成功记录、最近尝试状态和提示|

## 推送与重试

**只读排查时跳过本节，直接使用下方查询。** 同步预览可能在 `warehouse_media_tokens` 新建图片令牌，预览失败时还可能写入同步失败状态。单品“保存并同步”在保存后自动预览并提交，不弹二次确认。列表批量同步才会显示预览结果和确认按钮。两条路径分别见 `static/saved-sync.js` 和 `static/warehouse-ui.js`。

1. 先读已保存商品和版本。普通保存止于产品中心。保存并同步或列表批量推送才进入下列流程。
2. 以商品 ID 列表调用 `/api/warehouse-sync/preview`。核对新增、已有、关联问题及涉及规则。内存中的计划有效期约 20 分钟，进程重启后需重做预览。
3. `/api/warehouse-sync/commit` 接收预览令牌。每批最多 20 条规格，检查商品版本、依赖、归档状态和共享规则。后续批次重新向仓库预览，避免前一批改变共用实物后沿用旧依据。
4. 全部规格到达后，按每组最多 2000 条规格核对实物单价。分别读更新、一致、跳过及原因。最后核对两张同步记录表和仓库结果。
5. 失败时先确认产品中心是否已保存、哪些批次已生效。已完成批次不会整体回滚。版本冲突或计划过期时重新拉取并预览。不要通过删商品重建或清空库存来重试。

### 从仓库取回成本

这是独立的反向操作。`/api/warehouse-costs/preview` 用来核实影响范围，`/api/warehouse-costs/commit` 会把仓库单价写入产品中心，可能同时影响其他商品或共享规则。它会改成直接填单价并清除原报价数量等字段。只有业务明确要求采用仓库单价时才执行，提交前核对全部关联对象和原计价方式。见 `warehouse_sync.py` 的 `handle_costs`。

## 只读核对

仅在有访问权限的环境中，连接 `PRODUCT_CENTER_DATA` 下的 `products.sqlite3`，用 SQLite URI 的 `mode=ro` 或一致性快照。下列查询只列出当前未归档商品中无成功记录、版本有差异、失败或有提示的项。结果可能包含内部编码和价格，留在私有环境。

```sql
SELECT p.id, p.revision AS current_revision, s.revision AS synced_revision,
       s.at AS last_success_ms, t.revision AS attempt_revision,
       t.status, t.error, t.rules_basis
FROM products AS p
LEFT JOIN warehouse_syncs AS s ON s.product_id = p.id
LEFT JOIN warehouse_sync_states AS t ON t.product_id = p.id
WHERE p.archived = 0
  AND (s.revision IS NOT p.revision OR t.status = 'failed'
       OR COALESCE(t.error, '') <> '')
ORDER BY p.id;
```

此查询不检测仅共享规则发生的变化。另比对 `shared_rules.read` 返回的当前 `basis` 与最近尝试记录，结合仓库端回查判断。不要在查询后自动推送。

## 发布、备份与回退

用户要求上线时，先验证并提交本次发布范围内的本地更新，推送到 GitHub。确认远端目标分支的完整提交 SHA 与本次发布提交一致后，才能连接服务器，执行服务器上已有的项目发布脚本。推送失败或版本不一致时先解决问题，禁止直接上传本地文件或手动切换版本绕过脚本。发布后核对实际运行版本、服务状态和本次功能。

- 两个项目同时上线时，先逐个仓库完成 GitHub 版本核对，再连接服务器。分别记录提交 SHA、脚本执行结果和线上验收结果。
- 应用发布前核实实际服务指向、启动方式、依赖、环境变量和数据目录，记录上一版本。通过受保护的备份流程保留 SQLite 一致性副本及媒体、导入文件。`/api/backup` 会移除会话，但仍包含敏感业务资料，按私有备份管理。勿在 WAL 活跃时只复制主数据库文件。
- 在隔离目录试恢复。新版本沿用独立持久数据目录，验证登录、匿名只读、商品列表和图片。上线后核对实际运行文件。失败时切回前一版本，先评估模式兼容性和期间新增记录，不能随代码直接覆盖数据库。
- 修改同步逻辑时，在隔离仓库构造超过 20 行、共用实物、冲突成本和中途改版四个场景。记录重试前后余额、盘点时间、关联和快照，见 [验收要求](REQUIREMENTS.md) 及 [问题记录](../FINDINGS.md)。
