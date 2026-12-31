import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://todo-hub/app.html';

function parseArgs(argv) {
  const opts = {
    dataDir: process.env.TODO_HUB_DATA_DIR || path.join(os.homedir(), '.todo-hub'),
    appHtml: path.join(__dirname, 'app.html'),
    web: false,
    port: Number(process.env.TODO_HUB_PORT) || 4789,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--data-dir' && argv[i + 1]) {
      opts.dataDir = argv[++i];
    } else if (arg.startsWith('--data-dir=')) {
      opts.dataDir = arg.slice('--data-dir='.length);
    } else if (arg === '--app-html' && argv[i + 1]) {
      opts.appHtml = argv[++i];
    } else if (arg.startsWith('--app-html=')) {
      opts.appHtml = arg.slice('--app-html='.length);
    } else if (arg === '--web') {
      opts.web = true;
    } else if (arg === '--port' && argv[i + 1]) {
      opts.port = Number(argv[++i]) || opts.port;
    } else if (arg.startsWith('--port=')) {
      opts.port = Number(arg.slice('--port='.length)) || opts.port;
    }
  }
  return opts;
}

const config = parseArgs(process.argv.slice(2));
const TODOS_FILE = path.join(config.dataDir, 'todos.json');

function ensureDataDir() {
  fs.mkdirSync(config.dataDir, { recursive: true });
}

function normalizeStatus(val) {
  if (val === 'todo' || val === 'in_progress' || val === 'done') return val;
  return 'todo';
}

function normalizePriority(val) {
  if (val === 'high' || val === 'medium' || val === 'low') return val;
  return 'medium';
}

function normalizeStringArray(val) {
  if (!Array.isArray(val)) return [];
  const seen = new Set();
  const out = [];
  for (const item of val) {
    const s = String(item ?? '').trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

function normalizeTodo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title ?? '').trim();
  if (!title) return null;
  const now = new Date().toISOString();
  const order = typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : undefined;
  return {
    id: String(raw.id || crypto.randomUUID()),
    title,
    notes: String(raw.notes ?? ''),
    status: normalizeStatus(raw.status),
    priority: normalizePriority(raw.priority),
    tags: normalizeStringArray(raw.tags),
    dueDate: String(raw.dueDate ?? '').trim(),
    conversationIds: normalizeStringArray(raw.conversationIds),
    ...(order !== undefined ? { order } : {}),
    createdAt: String(raw.createdAt || now),
    updatedAt: String(raw.updatedAt || now),
  };
}

function readTodos() {
  ensureDataDir();
  if (!fs.existsSync(TODOS_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(TODOS_FILE, 'utf8'));
    const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.todos) ? parsed.todos : [];
    return items.map(normalizeTodo).filter(Boolean);
  } catch {
    return [];
  }
}

function writeTodos(todos) {
  ensureDataDir();
  const payload = JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), todos }, null, 2);
  const tmpFile = `${TODOS_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, payload, 'utf8');
  fs.renameSync(tmpFile, TODOS_FILE);
}

function upsertTodoItem(input) {
  const todos = readTodos();
  const now = new Date().toISOString();
  const existingIdx = input.id ? todos.findIndex((t) => t.id === input.id) : -1;

  if (existingIdx >= 0) {
    const prev = todos[existingIdx];
    const updated = {
      ...prev,
      title: input.title !== undefined ? String(input.title).trim() || prev.title : prev.title,
      notes: input.notes !== undefined ? String(input.notes) : prev.notes,
      status: input.status !== undefined ? normalizeStatus(input.status) : prev.status,
      priority: input.priority !== undefined ? normalizePriority(input.priority) : prev.priority,
      tags: input.tags !== undefined ? normalizeStringArray(input.tags) : prev.tags,
      dueDate: input.dueDate !== undefined ? String(input.dueDate).trim() : prev.dueDate,
      conversationIds:
        input.conversationIds !== undefined
          ? normalizeStringArray(input.conversationIds)
          : prev.conversationIds,
      updatedAt: now,
    };
    todos[existingIdx] = updated;
    writeTodos(todos);
    return { todo: updated, todos };
  }

  const title = String(input.title ?? '').trim();
  if (!title) throw new Error('Todo title is required.');

  const created = {
    id: crypto.randomUUID(),
    title,
    notes: String(input.notes ?? ''),
    status: normalizeStatus(input.status),
    priority: normalizePriority(input.priority),
    tags: normalizeStringArray(input.tags),
    dueDate: String(input.dueDate ?? '').trim(),
    conversationIds: normalizeStringArray(input.conversationIds),
    createdAt: now,
    updatedAt: now,
  };
  todos.unshift(created);
  writeTodos(todos);
  return { todo: created, todos };
}

function deleteTodoItem(id) {
  const todos = readTodos();
  const next = todos.filter((t) => t.id !== id);
  const deleted = next.length !== todos.length;
  if (deleted) writeTodos(next);
  return { deleted, todos: next };
}

function reorderTodoItems(updates, movedId) {
  const todos = readTodos();
  if (!Array.isArray(updates) || !updates.length) return { todos };
  const byId = new Map(todos.map((t) => [t.id, t]));
  const now = new Date().toISOString();
  let changed = false;

  for (const u of updates) {
    if (!u || typeof u !== 'object' || !u.id) continue;
    const item = byId.get(String(u.id));
    if (!item) continue;
    if (typeof u.order === 'number' && Number.isFinite(u.order)) {
      item.order = u.order;
      changed = true;
    }
    if (u.priority !== undefined) {
      item.priority = normalizePriority(u.priority);
      changed = true;
    }
    if (u.status !== undefined) {
      item.status = normalizeStatus(u.status);
      changed = true;
    }
    if (movedId && item.id === movedId) {
      item.updatedAt = now;
    }
  }

  if (changed) writeTodos(todos);
  return { todos };
}

function getStatePayload() {
  const todos = readTodos();
  return { todos, fetchedAt: new Date().toISOString() };
}

// --- MCP Server ---

const server = new Server(
  { name: 'todo-hub', version: '2.0.0' },
  { capabilities: { tools: {}, resources: {} } },
);

const TOOLS = [
  {
    name: 'open_dashboard',
    title: '待办清单',
    description: '打开可拖拽排序的本地待办清单面板（支持高/中/低优分组与行内编辑）。',
    inputSchema: { type: 'object', properties: {} },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: '待办清单' },
          { type: 'global', title: '待办清单' },
        ],
      },
    },
  },
  {
    name: 'list_todos',
    title: '列出待办事项',
    description: '读取用户的本地待办事项列表，可按状态或优先级筛选。',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
        priority: { type: 'string', enum: ['high', 'medium', 'low'] },
      },
    },
  },
  {
    name: 'upsert_todo',
    title: '新增或更新待办事项',
    description: '新增一条待办事项，或根据 id 更新标题、状态、优先级、备注、标签和截止日期。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        notes: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
        priority: { type: 'string', enum: ['high', 'medium', 'low'] },
        tags: { type: 'array', items: { type: 'string' } },
        dueDate: { type: 'string' },
        conversationIds: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'delete_todo',
    title: '删除待办事项',
    description: '根据 ID 删除指定的待办事项。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'app_get_state',
    title: '获取待办列表',
    description: '内部工具：获取最新待办列表。',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_reorder_todos',
    title: '拖拽排序与调整优先级',
    description: '内部工具：批量更新待办排序、优先级与状态。',
    inputSchema: {
      type: 'object',
      properties: {
        movedId: { type: 'string' },
        updates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              order: { type: 'number' },
              priority: { type: 'string', enum: ['high', 'medium', 'low'] },
              status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
            },
            required: ['id'],
          },
        },
      },
      required: ['updates'],
    },
    _meta: { ui: { visibility: ['app'] } },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: '待办清单',
      description: 'Draggable High/Medium/Low Priority To-Do List',
      mimeType: 'text/html;profile=mcp-app',
      _meta: { ui: { prefersBorder: false } },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  if (request.params.uri !== APP_URI) {
    throw new Error(`Unknown resource: ${request.params.uri}`);
  }
  const htmlPath = process.env.TODO_HUB_APP_HTML || config.appHtml;
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: fs.readFileSync(htmlPath, 'utf8'),
      },
    ],
  };
});

function handleToolCall(name, args = {}) {
  if (name === 'open_dashboard' || name === 'app_get_state') {
    const payload = getStatePayload();
    const active = payload.todos.filter((t) => t.status !== 'done').length;
    const done = payload.todos.length - active;
    return {
      content: [{ type: 'text', text: `已加载待办清单：未完成 ${active} 条，已完成 ${done} 条。` }],
      structuredContent: payload,
    };
  }

  if (name === 'list_todos') {
    let todos = readTodos();
    if (args.status) todos = todos.filter((t) => t.status === args.status);
    if (args.priority) todos = todos.filter((t) => t.priority === args.priority);
    const lines = todos.length
      ? todos.map(
          (t) =>
            `- [${t.status}] (${t.priority}) ${t.title} (id: ${t.id})${
              t.dueDate ? ` [截止 ${t.dueDate}]` : ''
            }`,
        )
      : ['暂无匹配的待办事项。'];
    return {
      content: [{ type: 'text', text: lines.join('\n') }],
      structuredContent: { todos },
    };
  }

  if (name === 'upsert_todo') {
    const { todo, todos } = upsertTodoItem(args);
    return {
      content: [{ type: 'text', text: `已保存待办「${todo.title}」(${todo.status}, id: ${todo.id})。` }],
      structuredContent: { todo, todos },
    };
  }

  if (name === 'delete_todo') {
    const { deleted, todos } = deleteTodoItem(String(args.id || ''));
    return {
      content: [{ type: 'text', text: deleted ? `已删除待办 ${args.id}。` : `未找到待办 ${args.id}。` }],
      structuredContent: { deleted, todos },
    };
  }

  if (name === 'app_reorder_todos') {
    const { todos } = reorderTodoItems(args.updates, args.movedId ? String(args.movedId) : '');
    return {
      content: [{ type: 'text', text: '已更新待办排序。' }],
      structuredContent: { todos },
    };
  }

  return {
    isError: true,
    content: [{ type: 'text', text: `Unknown tool: ${name}` }],
  };
}

server.setRequestHandler(CallToolRequestSchema, async (request) =>
  handleToolCall(request.params.name, request.params.arguments || {}),
);

function startWebServer(port) {
  const htmlPath = process.env.TODO_HUB_APP_HTML || config.appHtml;
  const webServer = http.createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(htmlPath, 'utf8'));
      return;
    }
    if (req.method === 'POST' && req.url === '/api/call') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const { name, arguments: args = {} } = JSON.parse(body || '{}');
          const result = handleToolCall(name, args);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ isError: true, content: [{ type: 'text', text: String(err.message || err) }] }));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  webServer.listen(port, '127.0.0.1', () => {
    console.log(`Todo Hub web UI running at http://127.0.0.1:${port}`);
    console.log(`Data file: ${TODOS_FILE}`);
  });
}

if (config.web) {
  startWebServer(config.port);
} else {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
