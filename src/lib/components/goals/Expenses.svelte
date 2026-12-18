<script lang="ts">
  import type { Expense, Subscription } from "$lib/types";
  import { createRepository } from "$lib/services/repository";
  import { awardXP, XP_VALUES } from "$lib/utils/xp";
  import PieChart from "$lib/components/PieChart.svelte";
  import { page } from "$app/state";
  import { currencyStore } from "$lib/stores/currency.svelte";

  let props: { userId?: string } = $props();
  const userId = $derived(
    props.userId ?? page.data.user?.id ?? page.data.session?.user?.id ?? "",
  );

  const repo = $derived(createRepository(userId));
  let expenses = $state<Expense[]>([]);
  let subscriptions = $state<Subscription[]>([]);
  let loading = $state(true);

  let showExpenseForm = $state(false);
  let editingExpenseId = $state<string | null>(null);
  let expenseForm = $state<Expense>({
    name: "",
    category: "",
    cost: 0,
    expense_date: new Date().toISOString().split("T")[0],
  });
  let isSubscription = $state(false);
  let subscriptionPeriod = $state(1);
  let showSubForm = $state(false);
  let editingSubId = $state<string | null>(null);
  let subForm = $state<Subscription>({
    name: "",
    category: "",
    cost: 0,
    start_date: "",
    period_months: 1,
    is_active: true,
  });

  let expenseFilterCategories = $state<string[]>([]);
  let expenseFilterText = $state("");
  let selectedExpenseIds = $state<string[]>([]);
  let expenseFilterStartDate = $state("");
  let expenseFilterEndDate = $state("");
  let saving = $state(false);

  function formatCurrency(amount: number): string {
    return currencyStore.format(amount);
  }

  const chartFormatter = $derived.by(() => {
    currencyStore.value;
    return (n: number) => currencyStore.format(n);
  });

  function initDates() {
    const now = new Date();
    expenseFilterStartDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    expenseFilterEndDate = "";
  }

  $effect(() => {
    if (typeof window !== "undefined" && !expenseFilterStartDate) {
      initDates();
    }
  });

  $effect(() => {
    if (userId && loading) {
      loadData();
    }
  });

  async function loadData() {
    if (!userId) return;
    const [expRes, subRes] = await Promise.all([
      repo.expenses.list(),
      repo.subscriptions.list(),
    ]);
    expenses = expRes.data || [];
    subscriptions = subRes.data || [];
    const validIds = new Set(expenses.map((e) => e.id).filter(Boolean));
    selectedExpenseIds = selectedExpenseIds.filter((id) => validIds.has(id));
    loading = false;
  }

  const selectedExpenses = $derived(
    expenses.filter((e) => e.id && selectedExpenseIds.includes(e.id)),
  );

  const selectedExpensesTotal = $derived(
    selectedExpenses.reduce((sum, e) => sum + (e.cost || 0), 0),
  );

  function toggleExpenseSelection(id: string, checked: boolean) {
    selectedExpenseIds = checked
      ? [...selectedExpenseIds, id]
      : selectedExpenseIds.filter((selectedId) => selectedId !== id);
  }

  function clearExpenseSelection() {
    selectedExpenseIds = [];
  }

  const usedCategories = $derived(
    [...new Set(expenses.map((e) => e.category))].filter(Boolean),
  );

  const categoryFilterLabel = $derived(
    expenseFilterCategories.length === 0
      ? "Todas"
      : expenseFilterCategories.length === 1
        ? expenseFilterCategories[0]
        : `${expenseFilterCategories.length} categorías`,
  );

  const filteredExpenses = $derived.by(() => {
    let result = [...expenses];
    if (expenseFilterCategories.length > 0) {
      result = result.filter((e) =>
        expenseFilterCategories.includes(e.category),
      );
    }
    const query = expenseFilterText.trim().toLowerCase();
    if (query) {
      result = result.filter(
        (e) =>
          e.name.toLowerCase().includes(query) ||
          e.category.toLowerCase().includes(query),
      );
    }
    if (expenseFilterStartDate) {
      result = result.filter((e) => e.expense_date >= expenseFilterStartDate);
    }
    if (expenseFilterEndDate) {
      result = result.filter((e) => e.expense_date <= expenseFilterEndDate);
    }
    return result;
  });

  const expensesTotal = $derived(
    filteredExpenses.reduce((sum, e) => sum + (e.cost || 0), 0),
  );

  const expensesByCategory = $derived.by(() => {
    const categories: Record<string, number> = {};
    for (const e of filteredExpenses) {
      const cat = e.category || "Sin categoría";
      categories[cat] = (categories[cat] || 0) + (e.cost || 0);
    }
    const grandTotal = Object.values(categories).reduce((a, b) => a + b, 0);
    return Object.entries(categories)
      .map(([name, total]) => ({
        name,
        total,
        percentage: grandTotal > 0 ? (total / grandTotal) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);
  });

  const expensesByMonth = $derived.by(() => {
    const months: Record<string, Expense[]> = {};
    for (const e of filteredExpenses) {
      const monthKey = e.expense_date.substring(0, 7);
      if (!months[monthKey]) months[monthKey] = [];
      months[monthKey].push(e);
    }
    return Object.entries(months)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, items]) => ({
        month,
        monthLabel: new Date(month + "-01").toLocaleDateString("es-ES", {
          year: "numeric",
          month: "long",
        }),
        items,
        total: items.reduce((sum, e) => sum + (e.cost || 0), 0),
      }));
  });

  function openSubForm(sub: Subscription) {
    editingSubId = sub.id ?? null;
    subForm = { ...sub };
    showSubForm = true;
  }

  function resetSubForm() {
    editingSubId = null;
    subForm = {
      name: "",
      category: "",
      cost: 0,
      start_date: "",
      period_months: 1,
      is_active: true,
    };
  }

  async function saveSub() {
    if (
      !editingSubId ||
      !subForm.name.trim() ||
      subForm.cost <= 0 ||
      !subForm.start_date
    )
      return;
    saving = true;
    await repo.subscriptions.update(editingSubId, {
      name: subForm.name.trim(),
      category: subForm.category.trim(),
      cost: subForm.cost,
      start_date: subForm.start_date,
      period_months: subForm.period_months,
      is_active: subForm.is_active,
    });
    saving = false;
    showSubForm = false;
    resetSubForm();
    await loadData();
  }

  function getNextPaymentDate(sub: Subscription): string {
    const base = sub.last_paid_date || sub.start_date;
    const next = new Date(base);
    next.setMonth(next.getMonth() + sub.period_months);
    return next.toISOString().split("T")[0];
  }

  function getDaysUntilPayment(sub: Subscription): number {
    const next = new Date(getNextPaymentDate(sub));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    next.setHours(0, 0, 0, 0);
    return Math.ceil(
      (next.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    );
  }

  function resetExpenseForm() {
    expenseForm = {
      name: "",
      category: "",
      cost: 0,
      expense_date: new Date().toISOString().split("T")[0],
    };
    editingExpenseId = null;
    isSubscription = false;
    subscriptionPeriod = 1;
  }

  async function saveExpense() {
    if (
      !expenseForm.name.trim() ||
      !expenseForm.category.trim() ||
      expenseForm.cost <= 0
    )
      return;
    saving = true;
    if (editingExpenseId) {
      await repo.expenses.update(editingExpenseId, { ...expenseForm });
    } else {
      await repo.expenses.insert(expenseForm);
      await awardXP(
        userId,
        "selfcare",
        "expense_logged",
        XP_VALUES.expense_logged,
        undefined,
        expenseForm.name,
      );
    }

    if (isSubscription && !editingExpenseId) {
      const nameKey = expenseForm.name.trim().toLowerCase();
      const existing =
        subscriptions.find(
          (s) =>
            s.is_active === true && s.name.trim().toLowerCase() === nameKey,
        ) ?? subscriptions.find((s) => s.name.trim().toLowerCase() === nameKey);
      if (existing?.id) {
        await repo.subscriptions.update(existing.id, {
          cost: expenseForm.cost,
          category: expenseForm.category,
          period_months: subscriptionPeriod,
          last_paid_date: expenseForm.expense_date,
          is_active: true,
        });
      } else {
        await repo.subscriptions.insert({
          name: expenseForm.name,
          category: expenseForm.category,
          cost: expenseForm.cost,
          start_date: expenseForm.expense_date,
          period_months: subscriptionPeriod,
          is_active: true,
          last_paid_date: expenseForm.expense_date,
        });
      }
    }

    showExpenseForm = false;
    resetExpenseForm();
    await loadData();
    saving = false;
  }

  function editExpense(e: Expense) {
    editingExpenseId = e.id || null;
    expenseForm = { ...e };
    isSubscription = false;
    showExpenseForm = true;
  }

  async function deleteExpense(id: string) {
    if (!confirm("¿Eliminar gasto?")) return;
    await repo.expenses.remove(id);
    await loadData();
  }

  function clearExpenseFilters() {
    expenseFilterCategories = [];
    expenseFilterText = "";
    initDates();
  }

  async function markSubscriptionPaid(sub: Subscription) {
    if (!sub.id) return;
    const today = new Date().toISOString().split("T")[0];
    await repo.subscriptions.update(sub.id, { last_paid_date: today });
    await repo.expenses.insert({
      name: sub.name,
      category: sub.category,
      cost: sub.cost,
      expense_date: today,
    });
    await loadData();
  }

  async function toggleSubscriptionActive(sub: Subscription) {
    if (!sub.id) return;
    await repo.subscriptions.update(sub.id, { is_active: !sub.is_active });
    await loadData();
  }

  async function deleteSubscription(id: string) {
    if (!confirm("¿Eliminar suscripción?")) return;
    await repo.subscriptions.remove(id);
    await loadData();
  }
</script>

<div class="fade-in">
  <div class="section-header">
    <div>
      <h2 class="section-title">Gastos</h2>
      <div class="section-subtitle">Controla tus finanzas</div>
    </div>
  </div>

  <div class="expenses-toolbar">
    <button
      class="btn btn-primary"
      onclick={() => {
        resetExpenseForm();
        showExpenseForm = true;
      }}>+ Agregar gasto</button
    >
    <button
      class="currency-toggle"
      onclick={() => currencyStore.toggle()}
      title="Cambiar moneda"
    >
      {currencyStore.value === "dollar" ? "$ Dólar" : "€ Euro"}
    </button>
  </div>

  <div class="expenses-filters">
    <label class="filter-label">
      <span>Buscar</span>
      <input
        type="search"
        bind:value={expenseFilterText}
        class="expense-filter-search"
        placeholder="Nombre o categoría..."
      />
    </label>
    <div class="filter-label">
      <span>Categoría</span>
      <details class="category-multiselect">
        <summary class="expense-filter-select" aria-label="Filtrar por categoría">
          <span>{categoryFilterLabel}</span>
          <span class="multiselect-arrow" aria-hidden="true">▾</span>
        </summary>
        <div class="multiselect-menu">
          <button
            type="button"
            class="multiselect-all"
            class:active={expenseFilterCategories.length === 0}
            onclick={() => (expenseFilterCategories = [])}>Todas</button
          >
          {#each usedCategories as cat}
            <label class="multiselect-option">
              <input type="checkbox" bind:group={expenseFilterCategories} value={cat} />
              <span>{cat}</span>
            </label>
          {/each}
        </div>
      </details>
    </div>
    <label class="filter-label">
      <span>Desde</span>
      <input
        type="date"
        bind:value={expenseFilterStartDate}
        class="expense-filter-date"
      />
    </label>
    <label class="filter-label">
      <span>Hasta</span>
      <input
        type="date"
        bind:value={expenseFilterEndDate}
        class="expense-filter-date"
      />
    </label>
    {#if expenseFilterCategories.length > 0 || expenseFilterText || expenseFilterEndDate}
      <button class="btn btn-ghost" onclick={clearExpenseFilters}
        >Limpiar</button
      >
    {/if}
  </div>

  {#if loading}
    <div
      class="card flex flex-col items-center gap-4 p-6"
      aria-busy="true"
      aria-label="Cargando gastos"
    >
      <div class="skeleton skeleton-circle h-56 w-56"></div>
      <div class="skeleton h-5 w-40"></div>
    </div>
  {:else if expenseFilterCategories.length === 0 && expensesByCategory.length > 0}
    <div class="card expenses-chart-card">
      <PieChart
        data={expensesByCategory}
        type="pie"
        title="Gastos Totales"
        moneyFormatter={chartFormatter}
      />
      <div class="expenses-total">
        Total: <span class="total-amount">{formatCurrency(expensesTotal)}</span>
      </div>
    </div>
  {:else if expenseFilterCategories.length > 0 && expensesByMonth.length > 0}
    {@const monthData = expensesByMonth}
    {@const grandTotal = monthData.reduce((sum, m) => sum + m.total, 0)}
    <div class="card expenses-total-card">
      <PieChart
        data={monthData.map((m) => ({
          name: m.monthLabel,
          total: m.total,
          percentage: grandTotal > 0 ? (m.total / grandTotal) * 100 : 0,
        }))}
        type="pie"
        title={expenseFilterCategories.length === 1
          ? `Gastos en ${expenseFilterCategories[0]}`
          : "Gastos filtrados"}
        moneyFormatter={chartFormatter}
      />
      <div class="expenses-total">
        Total: <span class="total-amount">{formatCurrency(expensesTotal)}</span>
      </div>
    </div>
  {/if}

  {#if selectedExpenses.length > 0}
    <div class="expense-selection-bar card" role="status" aria-live="polite">
      <span>
        <strong>{selectedExpenses.length}</strong>
        {selectedExpenses.length === 1
          ? "gasto seleccionado"
          : "gastos seleccionados"}
        · Suma:
        <strong class="selection-total"
          >{formatCurrency(selectedExpensesTotal)}</strong
        >
      </span>
      <button
        type="button"
        class="btn btn-ghost"
        onclick={clearExpenseSelection}>Limpiar selección</button
      >
    </div>
  {/if}

  {#if loading}
    <div class="expenses-groups" aria-busy="true" aria-label="Cargando gastos">
      {#each [1, 2, 3] as _}
        <div class="expense-item card">
          <div class="flex flex-1 flex-col gap-2">
            <div class="skeleton h-4 w-1/3"></div>
            <div class="skeleton h-3 w-1/5"></div>
          </div>
          <div class="skeleton h-4 w-20"></div>
        </div>
      {/each}
    </div>
  {:else if expensesByMonth.length === 0}
    <div class="empty-state card">Agrega tus primeros gastos</div>
  {:else}
    <div class="expenses-groups">
      {#each expensesByMonth as monthGroup}
        <div class="expense-month-group">
          <div class="expense-month-header">
            <h4 class="subscriptions-title">{monthGroup.monthLabel}</h4>
            <span class="month-total">{formatCurrency(monthGroup.total)}</span>
          </div>
          <div class="expense-items">
            {#each monthGroup.items as exp (exp.id)}
              <div class="expense-item card">
                {#if exp.id}
                  <input
                    type="checkbox"
                    class="expense-select"
                    checked={selectedExpenseIds.includes(exp.id)}
                    onchange={(e) =>
                      toggleExpenseSelection(exp.id!, e.currentTarget.checked)}
                    aria-label="Seleccionar {exp.name}"
                  />
                {/if}
                <div class="expense-info">
                  <div class="expense-name">{exp.name}</div>
                  <div class="expense-category">{exp.category}</div>
                </div>
                <div class="expense-meta">
                  <div class="expense-cost">{formatCurrency(exp.cost)}</div>
                  <div class="expense-date">
                    {new Date(exp.expense_date).toLocaleDateString("es-ES")}
                  </div>
                </div>
                <div class="card-actions-inline">
                  <button
                    class="small-btn btn-secondary"
                    onclick={() => editExpense(exp)}>🖋</button
                  >
                  <button
                    class="small-btn btn-ghost"
                    onclick={() => deleteExpense(exp.id!)}>✕</button
                  >
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {/if}

  {#if subscriptions.length > 0}
    <div class="subscriptions-section">
      <h3 class="subscriptions-title">Suscripciones</h3>
      <div class="subscriptions-list">
        {#each subscriptions as sub (sub.id)}
          {@const nextDate = getNextPaymentDate(sub)}
          {@const daysLeft = getDaysUntilPayment(sub)}
          <div class="subscription-item card" class:inactive={!sub.is_active}>
            <div class="sub-info">
              <div class="sub-name">{sub.name}</div>
              <div class="sub-category">{sub.category}</div>
            </div>
            <div class="sub-dates">
              <div
                class="sub-next"
                class:urgent={sub.is_active && daysLeft <= 5}
              >
                Próximo: {new Date(nextDate).toLocaleDateString("es-ES")}
                {#if sub.is_active && daysLeft <= 5}
                  <span class="sub-days-badge">({daysLeft}d)</span>
                {/if}
              </div>
              <div class="sub-start">
                Inicio: {new Date(sub.start_date).toLocaleDateString("es-ES")}
              </div>
            </div>
            <div class="sub-cost">{formatCurrency(sub.cost)}</div>
            <div class="sub-actions">
              <button
                class="small-btn btn-secondary"
                onclick={() => openSubForm(sub)}>Editar</button
              >
              {#if sub.is_active}
                <button
                  class="small-btn btn-primary"
                  onclick={() => markSubscriptionPaid(sub)}>Pagado</button
                >
              {/if}
              <button
                class="small-btn btn-secondary"
                onclick={() => toggleSubscriptionActive(sub)}
              >
                {sub.is_active ? "Pausar" : "Activar"}
              </button>
              <button
                class="small-btn btn-ghost"
                onclick={() => deleteSubscription(sub.id!)}>✕</button
              >
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>

{#if showExpenseForm}
  <div
    class="modal-backdrop"
    role="presentation"
    onpointerdown={(e) => {
      if (e.target === e.currentTarget) {
        showExpenseForm = false;
        resetExpenseForm();
      }
    }}
    onkeydown={(e) =>
      e.key === "Escape" && ((showExpenseForm = false), resetExpenseForm())}
  >
    <div class="modal" role="document">
      <h3>{editingExpenseId ? "Editar gasto" : "Nuevo gasto"}</h3>
      <div class="form-group">
        <label for="expense-name">Nombre</label><input
          id="expense-name"
          bind:value={expenseForm.name}
          placeholder="¿En qué gastaste?"
        />
      </div>
      <div class="form-group">
        <label for="expense-category">Categoría</label>
        <input
          id="expense-category"
          bind:value={expenseForm.category}
          placeholder="Ej: Comida, Transporte..."
          list="expense-categories"
        />
        <datalist id="expense-categories">
          {#each usedCategories as cat}
            <option value={cat}></option>
          {/each}
        </datalist>
      </div>
      <div class="form-group">
        <label for="expense-cost">Costo ({currencyStore.symbol})</label><input
          id="expense-cost"
          type="number"
          bind:value={expenseForm.cost}
          onfocus={(e) => e.currentTarget.select()}
          min="0"
          step="0.01"
          placeholder="0.00"
        />
      </div>
      <div class="form-group">
        <label for="expense-date">Fecha</label><input
          id="expense-date"
          type="date"
          bind:value={expenseForm.expense_date}
        />
      </div>
      {#if !editingExpenseId}
        <div class="form-group form-check">
          <label class="check-label">
            <input type="checkbox" bind:checked={isSubscription} />
            <span>Es suscripción</span>
          </label>
        </div>
        {#if isSubscription}
          <div class="form-group">
            <label for="sub-period">Cada cuántos meses</label><input
              id="sub-period"
              type="number"
              bind:value={subscriptionPeriod}
              min="1"
              max="24"
            />
          </div>
        {/if}
      {/if}
      <div class="form-actions">
        <button
          class="btn btn-secondary"
          onclick={() => {
            showExpenseForm = false;
            resetExpenseForm();
          }}>Cancelar</button
        >
        <button
          class="btn btn-primary"
          onclick={saveExpense}
          disabled={saving ||
            !expenseForm.name.trim() ||
            !expenseForm.category.trim() ||
            expenseForm.cost <= 0}>{saving ? "..." : "Guardar"}</button
        >
      </div>
    </div>
  </div>
{/if}

{#if showSubForm}
  <div
    class="modal-backdrop"
    role="presentation"
    onpointerdown={(e) => {
      if (e.target === e.currentTarget) {
        showSubForm = false;
        resetSubForm();
      }
    }}
    onkeydown={(e) =>
      e.key === "Escape" && ((showSubForm = false), resetSubForm())}
  >
    <div class="modal" role="document">
      <h3>Editar suscripción</h3>
      <div class="form-group">
        <label for="sub-name">Nombre</label><input
          id="sub-name"
          bind:value={subForm.name}
          placeholder="Ej: Netflix, Spotify..."
        />
      </div>
      <div class="form-group">
        <label for="sub-category">Categoría</label>
        <input
          id="sub-category"
          bind:value={subForm.category}
          placeholder="Ej: Ocio, Software..."
          list="expense-categories"
        />
      </div>
      <div class="form-group">
        <label for="sub-cost">Costo ({currencyStore.symbol})</label><input
          id="sub-cost"
          type="number"
          bind:value={subForm.cost}
          onfocus={(e) => e.currentTarget.select()}
          min="0"
          step="0.01"
        />
      </div>
      <div class="form-group">
        <label for="sub-start">Fecha de inicio</label><input
          id="sub-start"
          type="date"
          bind:value={subForm.start_date}
        />
      </div>
      <div class="form-group">
        <label for="sub-period-modal">Cada cuántos meses</label><input
          id="sub-period-modal"
          type="number"
          bind:value={subForm.period_months}
          min="1"
          max="24"
        />
      </div>
      <div class="form-group form-check">
        <label class="check-label">
          <input type="checkbox" bind:checked={subForm.is_active} />
          <span>Activa</span>
        </label>
      </div>
      <div class="form-actions">
        <button
          class="btn btn-secondary"
          onclick={() => {
            showSubForm = false;
            resetSubForm();
          }}>Cancelar</button
        >
        <button
          class="btn btn-primary"
          onclick={saveSub}
          disabled={saving ||
            !subForm.name.trim() ||
            !subForm.start_date ||
            subForm.cost <= 0}>{saving ? "..." : "Guardar"}</button
        >
      </div>
    </div>
  </div>
{/if}

<style>
  .expenses-toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
  }

  .currency-toggle {
    padding: 6px 14px;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: var(--bg2);
    color: var(--text2);
    font-size: 13px;
    font-family: var(--font-mono);
    cursor: pointer;
    transition: all var(--transition);
  }

  .currency-toggle:hover {
    border-color: var(--accent);
    color: var(--text);
  }

  .expenses-filters {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 20px;
    align-items: flex-end;
  }

  .filter-label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--text3);
  }

  .expense-filter-select,
  .expense-filter-date,
  .expense-filter-search {
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg2);
    color: var(--text);
    font-size: 13px;
  }

  .expense-filter-search {
    width: 180px;
  }

  .category-multiselect {
    position: relative;
    min-width: 150px;
  }

  .category-multiselect summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 150px;
    cursor: pointer;
    list-style: none;
  }

  .category-multiselect summary::-webkit-details-marker {
    display: none;
  }

  .category-multiselect[open] summary {
    border-color: var(--accent);
  }

  .multiselect-arrow {
    color: var(--text3);
    font-size: 10px;
  }

  .category-multiselect[open] .multiselect-arrow {
    transform: rotate(180deg);
  }

  .multiselect-menu {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 20;
    min-width: 180px;
    max-height: 220px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px;
    background: var(--bg2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  .multiselect-all {
    padding: 6px 8px;
    border-radius: var(--radius);
    text-align: left;
    font-size: 12px;
    color: var(--text2);
  }

  .multiselect-all:hover,
  .multiselect-all.active {
    background: var(--bg3);
    color: var(--text);
  }

  .multiselect-option {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: var(--radius);
    font-size: 12px;
    color: var(--text2);
    cursor: pointer;
  }

  .multiselect-option:hover {
    background: var(--bg3);
    color: var(--text);
  }

  .multiselect-option input[type="checkbox"] {
    width: 14px;
    height: 14px;
    padding: 0;
    flex-shrink: 0;
    accent-color: var(--accent-green);
  }

  .expenses-total {
    text-align: center;
    font-size: 13px;
    color: var(--text2);
    font-family: var(--font-mono);
    margin-top: 8px;
  }

  .total-amount {
    font-weight: 700;
    color: var(--accent-yellow);
    font-size: 16px;
  }

  .expenses-groups {
    display: flex;
    flex-direction: column;
    gap: 20px;
    margin-top: 20px;
  }

  .expense-month-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .expense-month-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--border);
  }

  .month-label {
    font-size: 14px;
    font-weight: 700;
    color: var(--text);
  }

  .month-total {
    font-size: 14px;
    font-weight: 700;
    color: var(--accent-yellow);
    font-family: var(--font-mono);
  }

  .expense-items {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .expense-item {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .expense-select {
    width: 16px;
    height: 16px;
    padding: 0;
    flex-shrink: 0;
    accent-color: var(--accent-green);
    cursor: pointer;
  }

  .expense-selection-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 16px;
    padding: 10px 16px;
    font-size: 13px;
    color: var(--text2);
    font-family: var(--font-mono);
  }

  .selection-total {
    color: var(--accent-yellow);
  }

  .expense-info {
    flex: 1;
    min-width: 0;
  }

  .expense-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }

  .expense-category {
    font-size: 11px;
    color: var(--text3);
    margin-top: 2px;
  }

  .expense-meta {
    text-align: right;
  }

  .expense-cost {
    font-size: 13px;
    font-weight: 700;
    color: var(--accent-yellow);
    font-family: var(--font-mono);
  }

  .expense-date {
    font-size: 11px;
    color: var(--text3);
    font-family: var(--font-mono);
    margin-top: 2px;
  }

  .subscriptions-section {
    margin-top: 32px;
  }

  .subscriptions-title {
    font-size: 16px;
    font-weight: 700;
    color: var(--text);
    margin-bottom: 12px;
    text-transform: capitalize;
  }

  .subscriptions-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .subscription-item {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .subscription-item.inactive {
    opacity: 0.5;
  }

  .sub-info {
    flex: 1;
    min-width: 120px;
  }

  .sub-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }

  .sub-category {
    font-size: 11px;
    color: var(--text3);
    margin-top: 2px;
  }

  .sub-dates {
    font-size: 11px;
    color: var(--text2);
    font-family: var(--font-mono);
  }

  .sub-next {
    margin-bottom: 2px;
  }
  .sub-next.urgent {
    color: var(--accent-red);
  }
  .sub-start {
    color: var(--text3);
  }

  .sub-days-badge {
    font-weight: 700;
  }

  .sub-cost {
    font-size: 13px;
    font-weight: 700;
    color: var(--accent-yellow);
    font-family: var(--font-mono);
    min-width: 80px;
    text-align: right;
  }

  .sub-actions {
    display: flex;
    gap: 4px;
  }

  .form-check {
    margin-bottom: 8px;
  }

  .check-label {
    display: grid;
    grid-template-columns: 25px 1fr;
    gap: 8px;
    font-size: 13px;
    color: var(--text2);
    cursor: pointer;
  }

  .check-label input[type="checkbox"] {
    accent-color: var(--accent-green);
    border: 0;
    outline: var(--accent-green);
  }
</style>
