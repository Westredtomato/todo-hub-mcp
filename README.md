# Todo Hub (MCP Server + Interactive UI)

一个**通用、本地优先、零账号、开箱即用**的待办清单 MCP Server + 拖拽交互面板。

支持 **Codex CLI**、**DeepSeek Harness**、**Claude Code**、**Cursor**、**Antigravity** 以及任意标准 MCP 客户端，也可直接起本地浏览器页面使用。

## 特性 / Features

- **通用标准 MCP（stdio）**：开箱接入任何支持 MCP 的 AI Agent（Codex、DeepSeek Harness、Claude Code、Cursor、Windsurf、Antigravity 等）。
- **高 / 中 / 低优分组 + 拖拽排序**：固定展示 `高优 / 中优 / 低优`（已完成折叠在底部），支持同组拖动排序与跨组调整优先级，顺序持久化到本地 JSON。
- **行内直接编辑标题**：点击标题原地修改（回车/失焦保存，`Esc` 取消），支持标签点击筛选与搜索。
- **双模式 UI**：
  - 在支持 **MCP Apps** 的宿主（如 Antigravity）中自动渲染为内置侧边栏 / 全页面板；
  - 在纯终端宿主（如 Codex / Claude Code / DeepSeek Harness）中，可随时运行 `--web` 在浏览器打开同一套拖拽面板，读写同一份本地数据。
- **真正的开箱即用**：单文件打包产物（`dist/server.mjs` + `dist/app.html`），零第三方运行时依赖，无需注册账号或配置 Key。

---

## 快速开始 / Quick Start（全平台开箱即用）

前提：本机已安装 **Node.js 20+**。

### 方式 1：免克隆直接运行（推荐，适用 Codex / Claude Code / DeepSeek Harness / Cursor）

直接通过 `npx` 启动，数据默认保存在 `~/.todo-hub/todos.json`（可通过 `TODO_HUB_DATA_DIR` 或 `--data-dir` 自定义，多个 Agent 工具可共享同一份待办）：

#### Codex CLI (`~/.codex/config.toml`)
```toml
[mcp_servers.todo-hub]
command = "npx"
args = ["-y", "github:Westredtomato/antigravity-todo-hub"]
```

#### Claude Code
```bash
claude mcp add todo-hub -- npx -y github:Westredtomato/antigravity-todo-hub
```

#### Cursor / Windsurf / DeepSeek Harness / 通用 `mcp.json`
```json
{
  "mcpServers": {
    "todo-hub": {
      "command": "npx",
      "args": ["-y", "github:Westredtomato/antigravity-todo-hub"]
    }
  }
}
```

> 如果更偏好本地固定路径（离线秒启），先 `git clone https://github.com/Westredtomato/antigravity-todo-hub.git ~/.todo-hub-app`，然后把 `command` 设为 `"node"`、`args` 设为 `["/你的路径/.todo-hub-app/dist/server.mjs"]` 即可，**无需 `npm install`**。

---

### 方式 2：作为 Antigravity 插件安装（带原生侧边栏面板）

```bash
git clone https://github.com/Westredtomato/antigravity-todo-hub.git ~/.gemini/config/plugins/todo-hub
```

Antigravity 会自动发现并加载，在左侧栏和右侧辅助面板 `+` 菜单中出现 **「待办清单」** 入口。

---

### 方式 3：独立浏览器界面（配合终端 Agent 使用）

如果你在用 Codex / Claude Code / DeepSeek Harness 等纯命令行工具，又想随时打开可视化拖拽面板：

```bash
npx -y github:Westredtomato/antigravity-todo-hub --web
# 或本地克隆后：
node dist/server.mjs --web --port 4789
```

浏览器打开 `http://127.0.0.1:4789` 即可直接拖拽管理，与所有 MCP 客户端共享同一份 `~/.todo-hub/todos.json`。

---

## 环境变量与参数

| 参数 / 环境变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `--data-dir <dir>` / `TODO_HUB_DATA_DIR` | `~/.todo-hub` | `todos.json` 存储目录（多客户端配同一路径即可共享） |
| `--web` | `false` | 启动本地 HTTP 服务提供独立浏览器面板 |
| `--port <port>` / `TODO_HUB_PORT` | `4789` | `--web` 模式监听端口（仅绑定 `127.0.0.1`） |

## 提供的 MCP 工具

| Tool | 说明 |
| :--- | :--- |
| `list_todos` | 按状态或优先级读取本地待办列表 |
| `upsert_todo` | 新增或更新待办事项（标题、优先级、状态、标签、截止日期、备注） |
| `delete_todo` | 按 ID 删除待办事项 |
| `open_dashboard` | 在支持 MCP Apps 的客户端打开交互面板；纯文本客户端返回待办汇总 |

## 二次开发 / Development

```bash
npm install
npm run build
```

## License

[MIT](./LICENSE)
