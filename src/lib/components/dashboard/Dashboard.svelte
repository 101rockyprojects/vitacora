<script lang="ts">
  import { page } from "$app/state";
  import { browser } from "$app/environment";
  import { createRepository } from "$lib/services/repository";
  import WeekPlanner from "$lib/components/WeekPlanner.svelte";
  import type {
    Book,
    CalendarEvent,
    Task,
    Expense,
    CalendarTodo,
    Subscription,
    TimeMachine,
  } from "$lib/types";
  import { levelFromXp, getAreaXP } from "$lib/utils/xp";
  import { checkAndCreateNotifications, checkTimeMachineNotifications } from "$lib/utils/notifications";
  import Stats from "./Stats.svelte";
  import AreaXP from "./AreaXP.svelte";
  import TasksPanel from "./TasksPanel.svelte";
  import BooksPanel from "./BooksPanel.svelte";
  import ExpensesPanel from "./ExpensesPanel.svelte";
  import Motivational from "./Motivational.svelte";
  import { notificationStore } from "$lib/stores/notifications.svelte";

  let tasks = $state<Task[]>([]);
  let books = $state<Book[]>([]);
  let calEvents = $state<CalendarEvent[]>([]);
  let calendarTodos = $state<CalendarTodo[]>([]);
  let expenses = $state<Expense[]>([]);
  let subscriptions = $state<Subscription[]>([]);
  let timeMachines = $state<TimeMachine[]>([]);
  let areaXP: Record<string, number> = $state({});
  let totalXP = $derived(Object.values(areaXP).reduce((a, b) => a + b, 0));
  let globalLevel = $derived(levelFromXp(totalXP));
  let loading = $state(true);
  const userId = $derived(
    page.data.user?.id ?? page.data.session?.user?.id ?? "",
  );
  const repo = $derived(createRepository(userId));
  let initialized = $state(false);
  let userBadgesCount = $state(0);

  const now = new Date();
  const greeting =
    now.getHours() < 12
      ? "Buenos días"
      : now.getHours() < 18
        ? "Buenas tardes"
        : "Buenas noches";

  $effect(() => {
    if (userId && !initialized) {
      initialized = true;
      void loadDashboard();
    }
  });

  async function loadDashboard() {
    const [tasksRes, booksRes, badgesRes, calRes, expRes, calTodosRes, subRes, tmRes] =
      await Promise.all([
        repo.tasks.list(),
        repo.books.list(),
        repo.userBadges.listIds(),
        repo.calendar.list(),
        repo.expenses.list(),
        repo.calendarTodos.list(),
        repo.subscriptions.listActive(),
        repo.timeMachines.list(),
      ]);

    tasks = tasksRes.data || [];
    books = booksRes.data || [];
    calEvents = calRes.data || [];
    calendarTodos = calTodosRes.data || [];
    expenses = expRes.data || [];
    subscriptions = subRes.data || [];
    timeMachines = tmRes.data || [];
    userBadgesCount = badgesRes.data?.length || 0;
    areaXP = await getAreaXP(userId);
    loading = false;

    checkAndCreateNotifications(tasks, calEvents, calendarTodos, subscriptions);
    checkTimeMachineNotifications(timeMachines);

    if (browser && localStorage.getItem("vitacora_just_logged_in")) {
      localStorage.removeItem("vitacora_just_logged_in");
      notificationStore.addNotification({
        type: "info",
        title: "¡Bienvenido/a!",
        message: "Has iniciado sesión correctamente.",
      });
    }
  }
</script>

<div class="dashboard fade-in">
  <div class="dash-header">
    <div>
      <h1 class="dash-greeting">{greeting} ⊶</h1>
      <p class="dash-date">
        {now.toLocaleDateString("es-ES", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        })}
      </p>
    </div>
    <div class="dash-global-xp">
      <div class="global-level">
        <span class="level-num">{globalLevel.level}</span>
        <span class="level-label">nivel</span>
      </div>
      <div class="xp-info">
        <div class="xp-nums">
          <span>{globalLevel.progress}</span>
          <span class="xp-sep">/</span>
          <span>{globalLevel.nextLevelXp} XP</span>
        </div>
        <div class="progress-track" style="width:160px;">
          <div
            class="progress-fill xp-bar-fill"
            style="width:{(globalLevel.progress / globalLevel.nextLevelXp) *
              100}%;background:var(--accent);"
          ></div>
        </div>
      </div>
    </div>
  </div>

  <Stats {totalXP} {tasks} {books} {userBadgesCount} {loading} />

  <div class="dash-grid">
    <div class="bento-tasks"><TasksPanel {tasks} {loading} /></div>
    <div class="bento-books"><BooksPanel {books} {loading} /></div>
    <div class="bento-motive"><Motivational /></div>
    <div class="bento-expenses"><ExpensesPanel {expenses} {loading} /></div>
    <div class="bento-xp"><AreaXP bind:areaXP /></div>
    <div class="card week-card">
      <WeekPlanner events={calEvents} showEventList={false} {loading} />
    </div>
  </div>
</div>

<style>
  .dashboard {
    max-width: 1100px;
  }

  @media (min-width: 1151px) {
    .dashboard {
      max-width: 1440px;
    }
  }

  .dash-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 28px;
    flex-wrap: wrap;
    gap: 16px;
  }

  .dash-greeting {
    font-size: 28px;
    font-weight: 800;
    color: var(--text);
  }

  .dash-date {
    font-size: 13px;
    color: var(--text3);
    font-family: var(--font-mono);
    margin-top: 4px;
    text-transform: capitalize;
  }

  .dash-global-xp {
    display: flex;
    align-items: center;
    gap: 16px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: 12px 20px;
  }

  .global-level {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .level-num {
    font-family: var(--font-display);
    font-size: 28px;
    font-weight: 800;
    color: var(--accent);
    line-height: 1;
  }

  .level-label {
    font-size: 10px;
    color: var(--text3);
    font-family: var(--font-mono);
    text-transform: uppercase;
  }

  .xp-nums {
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--text2);
    margin-bottom: 6px;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .xp-sep {
    color: var(--text3);
  }

  .dash-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .dash-grid > :global(*) {
    min-width: 0;
  }

  .bento-tasks,
  .bento-books,
  .bento-motive,
  .bento-expenses,
  .bento-xp {
    display: flex;
  }

  .bento-tasks > :global(.card),
  .bento-books > :global(.card),
  .bento-motive > :global(.card),
  .bento-expenses > :global(.card),
  .bento-xp > :global(.card) {
    width: 100%;
  }

  .week-card {
    grid-column: 1;
  }

  @media (min-width: 768px) and (max-width: 1150px) {
    .dash-grid {
      grid-template-columns: 1fr 1fr;
    }
    .dash-header {
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }
    .dash-global-xp {
      width: 100%;
      justify-content: space-between;
    }
    .week-card {
      grid-column: span 2;
    }
  }

  @media (min-width: 1151px) {
    .dash-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-template-areas:
        "motive tasks exp exp"
        "xp     books exp exp";
    }
    .bento-tasks {
      grid-area: tasks;
    }
    .bento-books {
      grid-area: books;
    }
    .bento-expenses {
      grid-area: exp;
    }
    .bento-motive {
      grid-area: motive;
    }
    .bento-xp {
      grid-area: xp;
    }
    .week-card {
      grid-column: 1 / -1;
    }
  }

  @media (min-width: 1151px) {
    .bento-tasks > :global(.card),
    .bento-books > :global(.card),
    .bento-expenses > :global(.card),
    .bento-xp > :global(.card),
    .bento-motive > :global(.card) {
      height: 100%;
    }
    .week-card {
      height: 100%;
    }
  }
</style>
