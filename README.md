# 文物藏品管理系统（小组项目 · 静态交互版）

Web 应用界面架构与交互实践课程项目。五个业务模块共用一套界面风格、一套数据字段、一套跳转参数，纯 HTML + CSS + JavaScript，无后端。

## 怎么本地打开

- 直接双击根目录 `index.html`（数据是本地模拟，`file://` 可用）
- 或在本目录执行 `python -m http.server 8000`，访问 `http://localhost:8000`
- 演示直达：`index.html?autologin=1&role=keeper`

## 目录

```
index.html                  统一入口：角色登录 + 五个模块导航
assets/css/common.css       全组共用样式（顶栏、卡片、按钮、表格、状态标签）
assets/js/common.js         全组共用脚本（取参数、角色、跳转、存储、标签）
modules/r01-register/       R01 基础资料登记      A
modules/r02-archive/        R02 入藏建账          B
modules/r03-out-in/         R03 提用出库与验收归库  C —— 已完成
modules/r04-stocktake/      R04 库房盘点          D
modules/r05-query/          R05 查询与统计        E（组长）
data/*.json                 共享模拟数据（藏品档案、提用申请、出入库记录）
docs/                       集成约定（协作规则、参数约定、发布与验收清单）
```

## 分工与目录归属

按目录划分负责人，不靠文件名区分人。只在自己的目录里改；公共文件（`index.html`、`assets/`、`data/`、`docs/`）由组长统一维护，别人不要直接改。

| 目录 | 模块 | 角色 | GitHub 账号 | 状态 |
|---|---|---|---|---|
| `modules/r01-register/` | R01 基础资料登记 | A | @xi6fan | 待补 |
| `modules/r02-archive/` | R02 入藏建账 | B | @xian5fan | 待补 |
| `modules/r03-out-in/` | R03 提用出库与验收归库 | C | @xi7fan | 已完成 |
| `modules/r04-stocktake/` | R04 库房盘点 | D | ＿＿＿＿ | 待补 |
| `modules/r05-query/` | R05 查询与统计 | E（组长） | ＿＿＿＿ | 待补 |

> 表格里 ＿＿＿＿ 的位置由本人填上自己的 GitHub 账号；第一列目录是谁的，就由谁负责。
## 跳转与参数约定（不要改）

| 参数 | 含义 | 示例 |
|---|---|---|
| `regNo` | 藏品总登记号 | `WW-2026-0001` |
| `reqNo` | 提用申请单号 | `TY-2026-0912-01` |
| `role` | 角色 key | `keeper` / `curator` / `analyst` |
| `from` | 来源模块 | `R02` |

页面里统一这样用：

```html
<script src="../../assets/js/common.js"></script>
<script>
  var regNo = WWMS.getParam('regNo');
  WWMS.goModule('R03', { regNo: regNo, from: 'R02' });
</script>
```

## 数据字段（全组对齐，字段名不许改）

- `collections.json`：`regNo / tempNo / name / category / era / store / status`（status：在库 \| 出库中 \| 未建账）
- `requests.json`：`reqNo / regNo / purpose / applicant / approval / voucher / expectBack / status`
- `out-records.json`：`id / regNo / outTime / purpose / voucher / handover / witness / dueDate / state`
- `return-records.json`：`id / outId / regNo / returnTime / result / damage / store / checker / overdueDays`

改状态的权限：R03 改「在库 ↔ 出库中」并更新库位；R04 只加盘点标记；R05 只读。

## 发布成网址（GitHub Pages）

1. 仓库设为 Public，把本目录全部文件上传/push 到 `main`，根目录必须有 `index.html`
2. Settings → Pages → Source 选 `Deploy from a branch` → Branch `main` + `/ (root)` → Save
3. 等 1–10 分钟，地址形如 `https://用户名.github.io/仓库名/`

注意：Pages 只能托管静态文件；路径一律相对路径；文件名全小写，Linux 大小写敏感。

## 协作

每人只改自己的 `modules/xxx/`；改 `assets/`、`data/`、根 `index.html` 前先在群里说。详细规则、故障排查、合并验收清单见 `docs/集成约定.md`。
