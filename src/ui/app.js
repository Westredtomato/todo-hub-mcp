import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const state = {
  todos: [],
  fetchedAt: '',
  collapsedGroups: new Set(['done']),
  tagFilter: '',
  search: '',
  busy: false,
};

const app = new App({ name: 'todo-hub', version: '2.0.0' }, {});
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const DRAG_GRIP_SVG = `<svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1.15"/><circle cx="7" cy="3" r="1.15"/><circle cx="3" cy="7" r="1.15"/><circle cx="7" cy="7" r="1.15"/><circle cx="3" cy="11" r="1.15"/><circle cx="7" cy="11" r="1.15"/></svg>`;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer = null;
function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}

function priorityLabel(p) {
  if (p === 'high') return '高优';
  if (p === 'low') return '低优';
  return '中优';
}

function compareOrder(a, b) {
  const aHas = typeof a.order === 'number' && Number.isFinite(a.order);
  const bHas = typeof b.order === 'number' && Number.isFinite(b.order);
  if (aHas && bHas && a.order !== b.order) return a.order - b.order;
  if (aHas !== bHas) return aHas ? -1 : 1;
  return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
}

const isStandaloneWeb = window.parent === window;

async function callServer(name, args = {}) {
  let res;
  if (isStandaloneWeb) {
    const httpRes = await fetch('/api/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, arguments: args }),
    });
    res = await httpRes.json();
  } else {
    res = await app.callServerTool({ name, arguments: args });
  }
  if (res?.isError) {
    throw new Error(res?.content?.[0]?.text || '操作失败');
  }
  return res?.structuredContent || {};
}

async function refreshState(silent = false) {
  if (state.busy) return;
  state.busy = true;
  try {
    const data = await callServer('app_get_state');
    if (Array.isArray(data.todos)) state.todos = data.todos;
    if (data.fetchedAt) state.fetchedAt = data.fetchedAt;
    render();
    if (!silent) showToast('已刷新');
  } catch (err) {
    if (!silent) showToast(`刷新失败: ${err.message}`);
  } finally {
    state.busy = false;
  }
}

// --- Rendering ---

function getFilteredTodos() {
  const q = state.search.trim().toLowerCase();
  return state.todos
    .filter((t) => {
      if (state.tagFilter && !(t.tags || []).includes(state.tagFilter)) return false;
      if (!q) return true;
      const hay = `${t.title} ${t.notes} ${(t.tags || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    })
    .sort(compareOrder);
}

function renderTodoRow(todo) {
  const isDone = todo.status === 'done';
  const tagsHtml = (todo.tags || [])
    .slice(0, 2)
    .map(
      (tag) =>
        `<button class="tag-chip" data-action="filter-tag" data-tag="${esc(tag)}" type="button">${esc(tag)}</button>`,
    )
    .join('');

  return `
    <div class="todo-row ${isDone ? 'is-done' : ''}" data-todo-id="${esc(todo.id)}">
      <span class="drag-handle" title="拖动排序或调整优先级">${DRAG_GRIP_SVG}</span>
      <input class="todo-check" type="checkbox" ${isDone ? 'checked' : ''} data-action="toggle-done" title="切换完成状态" />
      <div class="todo-row-main">
        <span class="todo-title" data-action="inline-edit-title" title="点击修改标题">${esc(todo.title)}</span>
        ${todo.notes ? `<div class="todo-notes" data-action="edit-todo" title="${esc(todo.notes)}">${esc(todo.notes)}</div>` : ''}
      </div>
      <div class="todo-row-meta">
        ${todo.dueDate ? `<span class="due-text">${esc(todo.dueDate)}</span>` : ''}
        ${tagsHtml}
      </div>
      <div class="row-actions">
        <button class="btn btn-xs" data-action="edit-todo" type="button">编辑</button>
        <button class="btn btn-xs danger" data-action="delete-todo" type="button">删除</button>
      </div>
    </div>
  `;
}

function render() {
  const activeCount = state.todos.filter((t) => t.status !== 'done').length;
  const doneCount = state.todos.length - activeCount;
  $('#summary-text').textContent = `待办 ${activeCount} · 已完成 ${doneCount}`;

  const tagBar = $('#active-tag-bar');
  if (state.tagFilter) {
    tagBar.classList.remove('hidden');
    $('#active-tag-name').textContent = state.tagFilter;
  } else {
    tagBar.classList.add('hidden');
  }

  const items = getFilteredTodos();
  const active = items.filter((t) => t.status !== 'done');
  const done = items.filter((t) => t.status === 'done');

  const groups = [
    { key: 'high', title: '高优', dot: 'high', items: active.filter((t) => t.priority === 'high') },
    { key: 'medium', title: '中优', dot: 'medium', items: active.filter((t) => t.priority === 'medium') },
    { key: 'low', title: '低优', dot: 'low', items: active.filter((t) => t.priority === 'low') },
  ];
  if (done.length > 0) {
    groups.push({ key: 'done', title: '已完成', dot: 'done', items: done });
  }

  $('#todo-content').innerHTML = `
    <div class="todo-groups">
      ${groups
        .map((g) => {
          const collapsed = state.collapsedGroups.has(g.key);
          return `
            <section class="todo-group ${collapsed ? 'collapsed' : ''}" data-drop-group="${g.key}">
              <button class="group-header" data-toggle-group="${g.key}" type="button">
                <span class="group-chevron">▾</span>
                <span class="prio-dot ${g.dot}"></span>
                <span>${g.title}</span>
                <span class="group-count">${g.items.length}</span>
              </button>
              <div class="group-list">
                ${
                  g.items.length
                    ? g.items.map(renderTodoRow).join('')
                    : `<div class="group-empty-drop">拖动待办到这里设为「${g.title}」</div>`
                }
              </div>
            </section>
          `;
        })
        .join('')}
    </div>
  `;
}

// --- Inline Title Edit ---

function startInlineTitleEdit(titleEl, todo, rowEl) {
  if (rowEl.classList.contains('is-editing')) return;
  rowEl.classList.add('is-editing');

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'inline-title-input';
  input.value = todo.title;

  titleEl.replaceWith(input);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);

  let finished = false;
  const finish = async (save) => {
    if (finished) return;
    finished = true;
    const nextTitle = input.value.trim();

    if (!save || !nextTitle || nextTitle === todo.title) {
      render();
      return;
    }

    state.todos = state.todos.map((t) => (t.id === todo.id ? { ...t, title: nextTitle } : t));
    render();

    try {
      const res = await callServer('upsert_todo', { id: todo.id, title: nextTitle });
      if (Array.isArray(res.todos)) {
        state.todos = res.todos;
        render();
      }
    } catch (err) {
      showToast(`修改失败: ${err.message}`);
      await refreshState(true);
    }
  };

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      finish(true);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
    }
  });

  input.addEventListener('blur', () => finish(true));
}

// --- Modal ---

function openTodoModal(todo) {
  $('#edit-id').value = todo.id;
  $('#edit-title').value = todo.title;
  $('#edit-priority').value = todo.priority;
  $('#edit-due').value = todo.dueDate || '';
  $('#edit-tags').value = (todo.tags || []).join(', ');
  $('#edit-notes').value = todo.notes || '';
  $('#todo-modal').classList.remove('hidden');
  $('#edit-title').focus();
}

function closeModal() {
  $('#todo-modal').classList.add('hidden');
}

// --- Events ---

$('#quick-add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titleEl = $('#quick-title');
  const title = titleEl.value.trim();
  if (!title) return;
  try {
    const res = await callServer('upsert_todo', {
      title,
      priority: $('#quick-priority').value,
      status: 'todo',
    });
    titleEl.value = '';
    if (Array.isArray(res.todos)) state.todos = res.todos;
    render();
  } catch (err) {
    showToast(`添加失败: ${err.message}`);
  }
});

$('#todo-edit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('#edit-id').value;
  const tags = $('#edit-tags')
    .value.split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    const res = await callServer('upsert_todo', {
      id,
      title: $('#edit-title').value.trim(),
      priority: $('#edit-priority').value,
      dueDate: $('#edit-due').value,
      tags,
      notes: $('#edit-notes').value,
    });
    if (Array.isArray(res.todos)) state.todos = res.todos;
    closeModal();
    render();
    showToast('已保存');
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
});

$('#edit-delete-btn').addEventListener('click', async () => {
  const id = $('#edit-id').value;
  if (!id) return;
  try {
    const res = await callServer('delete_todo', { id });
    if (Array.isArray(res.todos)) state.todos = res.todos;
    closeModal();
    render();
    showToast('已删除');
  } catch (err) {
    showToast(`删除失败: ${err.message}`);
  }
});

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-close-modal]')) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

$('#todo-content').addEventListener('click', async (e) => {
  const groupToggle = e.target.closest('[data-toggle-group]');
  if (groupToggle) {
    const key = groupToggle.getAttribute('data-toggle-group');
    if (state.collapsedGroups.has(key)) state.collapsedGroups.delete(key);
    else state.collapsedGroups.add(key);
    groupToggle.closest('.todo-group')?.classList.toggle('collapsed');
    return;
  }

  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.getAttribute('data-action');

  if (action === 'filter-tag') {
    const tag = actionEl.getAttribute('data-tag') || '';
    state.tagFilter = state.tagFilter === tag ? '' : tag;
    render();
    return;
  }

  const row = actionEl.closest('[data-todo-id]');
  const todo = state.todos.find((t) => t.id === row?.getAttribute('data-todo-id'));
  if (!todo) return;

  try {
    if (action === 'toggle-done') {
      const nextStatus = todo.status === 'done' ? 'todo' : 'done';
      state.todos = state.todos.map((t) => (t.id === todo.id ? { ...t, status: nextStatus } : t));
      render();
      const res = await callServer('upsert_todo', { id: todo.id, status: nextStatus });
      if (Array.isArray(res.todos)) state.todos = res.todos;
      render();
    } else if (action === 'inline-edit-title') {
      startInlineTitleEdit(actionEl, todo, row);
    } else if (action === 'edit-todo') {
      openTodoModal(todo);
    } else if (action === 'delete-todo') {
      const res = await callServer('delete_todo', { id: todo.id });
      if (Array.isArray(res.todos)) state.todos = res.todos;
      render();
      showToast('已删除');
    }
  } catch (err) {
    showToast(`操作失败: ${err.message}`);
  }
});

// --- Pointer Drag & Drop (no giant native HTML5 drag ghost) ---

const dragState = {
  id: null,
  active: false,
  startX: 0,
  startY: 0,
  rowEl: null,
  ghostEl: null,
  targetId: null,
  position: 'end',
  targetGroup: null,
};

function clearDropIndicators() {
  $$('#todo-content .drop-before, #todo-content .drop-after, #todo-content .drop-target-group').forEach(
    (el) => el.classList.remove('drop-before', 'drop-after', 'drop-target-group'),
  );
}

function resetDrag() {
  clearDropIndicators();
  if (dragState.rowEl) dragState.rowEl.classList.remove('is-dragging');
  if (dragState.ghostEl) dragState.ghostEl.remove();
  document.body.classList.remove('is-dragging-todo');
  dragState.id = null;
  dragState.active = false;
  dragState.rowEl = null;
  dragState.ghostEl = null;
  dragState.targetId = null;
  dragState.position = 'end';
  dragState.targetGroup = null;
}

$('#todo-content').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (e.target.closest('button, input, select, textarea, .todo-title, .todo-notes')) return;
  const row = e.target.closest('[data-todo-id]');
  if (!row || row.classList.contains('is-editing')) return;

  dragState.id = row.getAttribute('data-todo-id');
  dragState.startX = e.clientX;
  dragState.startY = e.clientY;
  dragState.rowEl = row;
  dragState.active = false;
});

window.addEventListener('pointermove', (e) => {
  if (!dragState.id) return;

  if (!dragState.active) {
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (Math.hypot(dx, dy) < 5) return;

    dragState.active = true;
    const todo = state.todos.find((t) => t.id === dragState.id);
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.textContent = todo ? todo.title : '';
    document.body.appendChild(ghost);
    dragState.ghostEl = ghost;
    dragState.rowEl?.classList.add('is-dragging');
    document.body.classList.add('is-dragging-todo');
  }

  if (dragState.ghostEl) {
    dragState.ghostEl.style.left = `${e.clientX + 12}px`;
    dragState.ghostEl.style.top = `${e.clientY - 14}px`;
  }

  const hit = document.elementFromPoint(e.clientX, e.clientY);
  const row = hit?.closest('[data-todo-id]');
  const group = hit?.closest('[data-drop-group]');
  clearDropIndicators();

  dragState.targetGroup = group ? group.getAttribute('data-drop-group') : null;

  if (row && row.getAttribute('data-todo-id') !== dragState.id) {
    const rect = row.getBoundingClientRect();
    const isBefore = e.clientY < rect.top + rect.height / 2;
    dragState.targetId = row.getAttribute('data-todo-id');
    dragState.position = isBefore ? 'before' : 'after';
    row.classList.add(isBefore ? 'drop-before' : 'drop-after');
  } else if (group) {
    const rows = Array.from(group.querySelectorAll('.todo-row')).filter(
      (r) => r.getAttribute('data-todo-id') !== dragState.id,
    );
    if (rows.length > 0 && !hit?.closest('.group-header')) {
      const last = rows[rows.length - 1];
      dragState.targetId = last.getAttribute('data-todo-id');
      dragState.position = 'after';
      last.classList.add('drop-after');
    } else {
      dragState.targetId = null;
      dragState.position = 'end';
      group.classList.add('drop-target-group');
    }
  }
});

window.addEventListener('pointerup', async () => {
  if (!dragState.id) return;
  const wasActive = dragState.active;
  const { id: movedId, targetId, position, targetGroup } = dragState;
  resetDrag();
  if (!wasActive || !targetGroup) return;

  const moved = state.todos.find((t) => t.id === movedId);
  if (!moved) return;

  const prevPriority = moved.priority;
  const prevStatus = moved.status;
  let nextPriority = moved.priority;
  let nextStatus = moved.status;

  if (targetGroup === 'done') {
    nextStatus = 'done';
  } else if (targetGroup === 'high' || targetGroup === 'medium' || targetGroup === 'low') {
    nextPriority = targetGroup;
    if (moved.status === 'done') nextStatus = 'todo';
  }

  const peers = state.todos
    .filter((t) => {
      if (t.id === movedId) return false;
      if (nextStatus === 'done') return t.status === 'done';
      return t.status !== 'done' && t.priority === nextPriority;
    })
    .sort(compareOrder);

  let insertIdx = peers.length;
  if (targetId) {
    const idx = peers.findIndex((t) => t.id === targetId);
    if (idx >= 0) insertIdx = position === 'before' ? idx : idx + 1;
  }

  const ordered = [...peers];
  ordered.splice(insertIdx, 0, moved);

  const updates = ordered.map((t, idx) =>
    t.id === movedId
      ? { id: t.id, order: idx, priority: nextPriority, status: nextStatus }
      : { id: t.id, order: idx },
  );

  const updateMap = new Map(updates.map((u) => [u.id, u]));
  state.todos = state.todos.map((t) => {
    const u = updateMap.get(t.id);
    return u ? { ...t, ...u } : t;
  });
  render();

  if (nextPriority !== prevPriority) {
    showToast(`已移至「${priorityLabel(nextPriority)}」`);
  } else if (nextStatus !== prevStatus) {
    showToast(nextStatus === 'done' ? '已完成' : '已重新打开');
  }

  try {
    const res = await callServer('app_reorder_todos', { movedId, updates });
    if (Array.isArray(res.todos)) {
      state.todos = res.todos;
      render();
    }
  } catch (err) {
    showToast(`保存排序失败: ${err.message}`);
    await refreshState(true);
  }
});

window.addEventListener('pointercancel', resetDrag);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && dragState.id) resetDrag();
});

$('#todo-search').addEventListener('input', (e) => {
  state.search = e.target.value;
  render();
});

$('#clear-tag-btn').addEventListener('click', () => {
  state.tagFilter = '';
  render();
});

$('#refresh-btn').addEventListener('click', () => refreshState(false));

// --- MCP App lifecycle ---

function applyHostCtx(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

app.ontoolresult = (result) => {
  if (Array.isArray(result?.structuredContent?.todos)) {
    state.todos = result.structuredContent.todos;
    state.fetchedAt = result.structuredContent.fetchedAt || new Date().toISOString();
    render();
  }
};

app.onhostcontextchanged = applyHostCtx;

(async () => {
  if (isStandaloneWeb) {
    await refreshState(true);
    return;
  }
  try {
    await app.connect();
    applyHostCtx(app.getHostContext());
    if (!state.fetchedAt) await refreshState(true);
  } catch {
    showToast('初始化失败');
  }
})();
