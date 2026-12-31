# Antigravity Todo Hub

一个为 **Google Antigravity** 打造的本地优先、零账号、开箱即用的待办清单插件（MCP Server + MCP App 交互面板）。

A local-first, zero-account, out-of-the-box draggable to-do list plugin for **Google Antigravity**.

## 特性 / Features

- **高 / 中 / 低优分组 + 拖拽排序**：固定展示 `高优 / 中优 / 低优`（已完成折叠在底部），支持同组内拖动排序、跨组拖动自动修改优先级或完成状态，排序自动持久化到本地 JSON。
- **行内直接编辑标题**：点击任意待办标题即可原地修改（回车或失焦保存，`Esc` 取消），无需反复开弹窗。
- **极简无干扰界面**：自动适配 Antigravity 亮/暗主题与原生字号，操作按钮仅悬停显示，支持标签点击筛选与实时搜索。
- **AI 双向协同**：在对话里直接让 Agent 查看、整理、批量新增/更新/删除待办，与左侧栏全页面板及右侧辅助面板实时同步。
- **开箱即用**：已打包单文件 `dist/server.mjs` 和 `dist/app.html`，零运行时第三方依赖，无需注册账号或配置 API Key。

## 安装 / Install（开箱即用）

前提：本机已安装 **Node.js 20+**。直接克隆到 Antigravity 插件目录即可，**无需 `npm install` 或手动编译**：

```bash
git clone https://github.com/Westredtomato/antigravity-todo-hub.git ~/.gemini/config/plugins/todo-hub
```

Antigravity 会自动发现并加载插件：
- 左侧导航栏将出现 **「待办清单」** 全页面板入口
- 对话右侧辅助面板 `+` 菜单也会提供 **「待办清单」** 入口
- 数据本地持久化在 `~/.gemini/antigravity/plugin_data/todo-hub/todos.json`

### 更新 / Update

```bash
cd ~/.gemini/config/plugins/todo-hub && git pull
```

## 提供的 MCP 工具 / MCP Tools

| Tool | 说明 |
| :--- | :--- |
| `open_dashboard` | 打开交互式待办清单面板（支持 `global` 全页与 `aux_pane` 侧边栏） |
| `list_todos` | 按状态或优先级读取本地待办列表 |
| `upsert_todo` | 新增或更新待办事项（标题、优先级、状态、标签、截止日期、备注） |
| `delete_todo` | 按 ID 删除待办事项 |

## 二次开发 / Development

```bash
npm install
npm run build
```

构建产物会生成到 `dist/server.mjs` 与 `dist/app.html`。

## License

[MIT](./LICENSE)
