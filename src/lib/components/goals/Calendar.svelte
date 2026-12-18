<script lang="ts">
  import type { CalendarEvent, CalendarTodo } from '$lib/types';
  import { createRepository } from '$lib/services/repository';
  import { awardXP, XP_VALUES } from '$lib/utils/xp';
  import WeekPlanner from '$lib/components/WeekPlanner.svelte';

  interface Props {
    userId: string;
    calEvents?: CalendarEvent[];
    calendarTodos?: CalendarTodo[];
    onRefresh?: () => void;
    loading?: boolean;
  }

  let { userId, calEvents = $bindable([]), calendarTodos = $bindable([]), onRefresh, loading = false }: Props = $props();

  const repo = $derived(createRepository(userId));

  let showCalForm = $state(false);
  let calForm = $state<CalendarEvent>({ event_name: '', event_date: '', type: 'event' });

  let todoInput = $state('');
  function toIsoDateLocal(d: Date): string {
    return d.toLocaleDateString('en-CA');
  }

  function toDdMmYyyy(value: string): string {
    const v = normalizeDate(value);
    if (!v) return '';
    const [yyyy, mm, dd] = v.split('-');
    return `${dd}-${mm}-${yyyy}`;
  }

  function normalizeDate(value: string): string {
    const v = value?.trim();
    if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    if (/^\d{2}-\d{2}-\d{4}$/.test(v)) {
      const [dd, mm, yyyy] = v.split('-');
      return `${yyyy}-${mm}-${dd}`;
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(v)) {
      const [dd, mm, yyyy] = v.split('/');
      return `${yyyy}-${mm}-${dd}`;
    }
    return v.length >= 10 ? v.slice(0, 10) : v;
  }

  function coerceDateInput(node: HTMLInputElement) {
    const next = normalizeDate(node.value);
    if (next && next !== node.value) node.value = next;
  }

  let todoDateInput = $state(toIsoDateLocal(new Date()));
  let editingTodoId = $state<string | null>(null);
  let editTodoName = $state('');
  let editTodoDate = $state('');

  let saving = $state(false);

  async function addTodo() {
    const name = todoInput.trim();
    if (!name || !todoDateInput) return;
    saving = true;
    await repo.calendarTodos.insert({ name, todo_date: normalizeDate(todoDateInput) });
    await awardXP(userId, 'selfcare', 'calendar_todo_added', XP_VALUES.calendar_todo_added, undefined, name);
    todoInput = '';
    todoDateInput = toIsoDateLocal(new Date());
    const { data } = await repo.calendarTodos.list();
    calendarTodos = data || [];
    saving = false;
  }

  function startEditTodo(todo: CalendarTodo) {
    editingTodoId = todo.id || null;
    editTodoName = todo.name;
    editTodoDate = normalizeDate(todo.todo_date);
  }

  async function saveEditTodo() {
    if (!editingTodoId || !editTodoName.trim() || !editTodoDate) return;
    saving = true;
    await repo.calendarTodos.update(editingTodoId, {
      name: editTodoName.trim(),
      todo_date: normalizeDate(editTodoDate)
    });
    editingTodoId = null;
    editTodoName = '';
    editTodoDate = '';
    const { data } = await repo.calendarTodos.list();
    calendarTodos = data || [];
    saving = false;
  }

  function cancelEditTodo() {
    editingTodoId = null;
    editTodoName = '';
    editTodoDate = '';
  }

  async function completeTodo(id: string) {
    if (!confirm('¿Marcar tarea como completada?')) return;
    const todoName = calendarTodos.find((t) => t.id === id)?.name;
    await awardXP(userId, 'selfcare', 'calendar_todo_added', XP_VALUES.calendar_todo_added, undefined, todoName);
    await repo.calendarTodos.remove(id);
    const { data } = await repo.calendarTodos.list();
    calendarTodos = data || [];
  }

  async function deleteTodo(id: string) {
    if (!confirm('¿Eliminar tarea sin completar?')) return;
    await repo.calendarTodos.remove(id);
    const { data } = await repo.calendarTodos.list();
    calendarTodos = data || [];
  }

  async function saveCal() {
    saving = true;
    await repo.calendar.insert(calForm);
    await awardXP(userId, 'selfcare', 'calendar_event_added', XP_VALUES.calendar_event_added, undefined, calForm.event_name);
    calForm = { event_name: '', event_date: '', type: 'event' };
    showCalForm = false;
    const { data } = await repo.calendar.list();
    calEvents = data || [];
    saving = false;
  }
</script>

<div class="fade-in">
  <div class="task-title">Pendientes</div>
  <div class="calendar-todo-section">
    <div class="todo-header">
      <div class="todo-form">
        <input
          type="text"
          bind:value={todoInput}
          placeholder="Nueva tarea..."
          class="todo-input"
          onkeydown={(e) => e.key === 'Enter' && addTodo()}
        />
        <input
          type="date"
          bind:value={todoDateInput}
          oninput={(e) => {
            coerceDateInput(e.currentTarget as HTMLInputElement);
            todoDateInput = (e.currentTarget as HTMLInputElement).value;
          }}
          class="todo-date"
        />
        <button class="btn btn-primary" onclick={addTodo} disabled={!todoInput.trim()}>+</button>
      </div>
    </div>
    {#if loading}
      <div class="todo-list" aria-busy="true" aria-label="Cargando pendientes">
        {#each [1, 2, 3] as _}
          <div class="skeleton skel-todo"></div>
        {/each}
      </div>
    {:else if calendarTodos.length === 0}
      <div class="empty-todos">Sin tareas pendientes</div>
    {:else}
      <div class="todo-list">
        {#each calendarTodos as todo (todo.id)}
          <div class="todo-item">
            {#if editingTodoId === todo.id}
              <div class="todo-edit-form">
                <input
                  type="text"
                  bind:value={editTodoName}
                  class="todo-edit-input"
                  onkeydown={(e) => e.key === 'Enter' && saveEditTodo()}
                />
                <input
                  type="date"
                  bind:value={editTodoDate}
                  oninput={(e) => {
                    coerceDateInput(e.currentTarget as HTMLInputElement);
                    editTodoDate = (e.currentTarget as HTMLInputElement).value;
                  }}
                  class="todo-edit-date"
                />
                <button class="btn btn-primary" onclick={saveEditTodo}>Guardar</button>
                <button class="btn btn-secondary" onclick={cancelEditTodo}>Cancelar</button>
              </div>
            {:else}
              <span class="todo-name">{todo.name}</span>
              <span class="todo-date-label">{toDdMmYyyy(todo.todo_date)}</span>
              <div class="todo-actions">
                <button class="small-btn btn-secondary" onclick={() => startEditTodo(todo)}>🖋</button>
                <button class="small-btn btn-primary" onclick={() => completeTodo(todo.id!)} title="Marcar como completada">✓</button>
                <button class="small-btn btn-ghost" onclick={() => deleteTodo(todo.id!)} title="Eliminar">✕</button>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
  <hr style="border: none; border-top: 1px solid var(--border); margin: 20px 0;" />
  <div class="tab-actions">
    <button class="btn btn-primary" onclick={() => { calForm = { event_name: '', event_date: '', type: 'event' }; showCalForm = true; }}>+ Agregar evento o día especial</button>
  </div>
  <WeekPlanner events={calEvents} todos={calendarTodos} {loading} />
</div>

{#if showCalForm}
  <div class="modal-backdrop" role="presentation" onpointerdown={(e) => {
        if (e.target === e.currentTarget) {
          showCalForm = false
        }
      }} onkeydown={(e) => e.key === 'Escape' && (showCalForm = false)}>
    <div class="modal" role="document">
      <h3>Nuevo evento</h3>
      <div class="form-group"><label for="cal-name">Nombre</label><input id="cal-name" bind:value={calForm.event_name} placeholder="Cumpleaños, viaje..." /></div>
      <div class="form-group"><label for="cal-date">Fecha</label><input id="cal-date" type="date" bind:value={calForm.event_date} /></div>
      <div class="form-group">
        <label for="cal-type">Tipo</label>
        <select id="cal-type" bind:value={calForm.type}>
          <option value="event">Evento</option>
          <option value="special_day">Día especial</option>
        </select>
      </div>
      <div class="form-actions">
        <button class="btn btn-secondary" onclick={() => showCalForm = false}>Cancelar</button>
        <button class="btn btn-primary" onclick={saveCal} disabled={saving}>{saving ? '...' : 'Guardar'}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .task-title {
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 700;
    color: var(--text);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    margin-bottom: 12px;
  }

  .calendar-todo-section {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: 20px;
    margin-bottom: 20px;
  }

  .todo-header {
    margin-bottom: 12px;
  }

  .todo-form {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .todo-input {
    flex: 1;
    min-width: 150px;
  }

  .todo-date {
    width: 150px;
  }

  .empty-todos {
    color: var(--text3);
    font-size: 13px;
    text-align: center;
    padding: 16px;
  }

  .todo-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .todo-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    background: var(--bg3);
    border-radius: 8px;
  }

  .todo-name {
    flex: 1;
    font-size: 14px;
    color: var(--text);
  }

  .todo-date-label {
    font-size: 12px;
    color: var(--text3);
    font-family: var(--font-mono);
  }

  .todo-actions {
    display: flex;
    gap: 4px;
  }

  .todo-edit-form {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    width: 100%;
  }

  .todo-edit-input {
    flex: 1;
    min-width: 150px;
  }

  .todo-edit-date {
    width: 150px;
  }

  .skel-todo {
    width: 100%;
    height: 44px;
  }
</style>
