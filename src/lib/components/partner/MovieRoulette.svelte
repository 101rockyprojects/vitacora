<script lang="ts">
  import { page } from "$app/state";
  import { createRepository } from "$lib/services/repository";
  import Toast from "$lib/components/Toast.svelte";
  import type { MovieWithRatings, SeriesProgress, SeriesSeasonProgress } from "$lib/types";
  import { awardXP, XP_VALUES } from "$lib/utils/xp";
  import { renderMd, formatLinks } from "$lib/utils/markdown";
  import {
    MAX_SERIES_EPISODES_PER_SEASON,
    MAX_SERIES_SEASONS,
    parseSeriesProgress,
    summarizeSeriesProgress,
    validateSeriesProgress,
  } from "$lib/utils/seriesProgress";

  const userId = $derived(
    page.data.user?.id ?? page.data.session?.user?.id ?? "",
  );
  const repo = $derived(userId ? createRepository(userId) : null);

  let initialized = $state(false);
  let movies = $state<MovieWithRatings[]>([]);
  let activeTab = $state<"movie" | "series">("movie");

  let filteredMovies = $derived(
    movies.filter((m) => (m.media_type || "movie") === activeTab),
  );
  let moviesWithoutRatings = $derived(
    filteredMovies.filter((m) => !m.user_rating),
  );

  let addText = $state("");
  let addSaving = $state(false);
  let addToast = $state(false);
  let addToastMsg = $state("");
  let addToastTimer: ReturnType<typeof setTimeout> | null = $state(null);

  let spinning = $state(false);
  let wheelAngle = $state(0);

  let modalMovie = $state<MovieWithRatings | null>(null);
  let modalTitle = $state("");
  let modalPoster = $state("");
  let modalResources = $state("");
  let modalMediaType = $state<"movie" | "series">("movie");
  let modalSeasons = $state<SeriesSeasonProgress[]>([]);
  let modalProgressSaveError = $state("");
  let modalUserRating = $state(0);
  let modalSaving = $state(false);
  let modalTextarea: HTMLTextAreaElement | null = $state(null);
  let wheelCanvas: HTMLCanvasElement | null = $state(null);

  const modalSeasonsError = $derived.by(() => {
    if (modalMediaType !== "series" || modalSeasons.length === 0) return "";
    return validateSeriesProgress({ seasons: modalSeasons }).error ?? "";
  });

  const modalProgressSummary = $derived(
    modalMediaType === "series" && modalSeasons.length > 0 && !modalSeasonsError
      ? summarizeSeriesProgress({ seasons: modalSeasons })
      : null,
  );

  const wheelColorVars = [
    "--accent-green",
    "--accent-yellow",
    "--accent-orange",
    "--accent-blue",
    "--accent-purple",
    "--accent-red",
  ];

  $effect(() => {
    if (userId && !initialized) {
      initialized = true;
      void init();
    }
  });

  $effect(() => {
    if (!modalTextarea) return;
    modalTextarea.style.height = "auto";
    modalTextarea.style.height = `${modalTextarea.scrollHeight}px`;
  });

  $effect(() => {
    if (!wheelCanvas) return;
    void moviesWithoutRatings.length;
    drawWheel();
  });

  async function init() {
    await loadData();
  }

  async function loadData() {
    if (!userId || !repo) return;
    const { data } = await repo.movieRatings.listFused();
    movies = (data as MovieWithRatings[]) || [];
  }

  function showToast(msg: string) {
    addToastMsg = msg;
    addToast = true;
    if (addToastTimer) clearTimeout(addToastTimer);
    addToastTimer = setTimeout(() => {
      addToast = false;
      addToastTimer = null;
    }, 2500);
  }

  async function addMovies() {
    if (!userId || !repo) {
      showToast("La sesión no está lista");
      return;
    }

    const parsedTitles = Array.from(
      new Set(
        addText
          .split(/[\n,]+/)
          .map((title) => title.replace(/^[-•*\s]+/, "").trim())
          .filter(Boolean)
          .map((title) => title.replace(/\s+/g, " ")),
      ),
    );

    if (!parsedTitles.length) return;

    const existing = new Set(movies.map((m) => m.title.toLowerCase().trim()));
    const toAdd = parsedTitles.filter(
      (title) => !existing.has(title.toLowerCase().trim()),
    );
    const skipped = parsedTitles.length - toAdd.length;

    if (!toAdd.length) {
      showToast("Todas las películas ya están en la lista");
      return;
    }

    addSaving = true;
    const { data, error } = await repo.movieWatchlist.insertMany(
      toAdd,
      activeTab,
    );
    if (error) {
      showToast("Error al agregar");
    } else {
      const newItems = Array.isArray(data) ? data : data ? [data] : [];
      if (newItems.length) {
        await awardXP(
          userId,
          "social",
          "movie_added",
          XP_VALUES.movie_added,
          undefined,
          `${newItems.length} nuevo${newItems.length === 1 ? "" : "s"} en la lista`,
        );
      }
      if (skipped > 0)
        showToast(`${skipped} título(s) omitido(s) por duplicado`);
      else showToast(`${toAdd.length} título(s) agregado(s)`);
      addText = "";
    }
    addSaving = false;
    await loadData();
  }

  async function deleteMovie(id: string) {
    if (!repo || !confirm("¿Eliminar este título?")) return;
    await repo.movieWatchlist.remove(id);
    await loadData();
  }

  function spin() {
    if (spinning || moviesWithoutRatings.length === 0) return;
    spinning = true;

    const spinDegrees = 3600 + Math.random() * 7200;
    wheelAngle += spinDegrees;

    const rotationRad = ((wheelAngle * Math.PI) / 180) % (2 * Math.PI);
    let originalAngle = -rotationRad;
    originalAngle =
      ((originalAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

    const arcRad = (2 * Math.PI) / moviesWithoutRatings.length;
    const targetIndex =
      Math.floor(originalAngle / arcRad) % moviesWithoutRatings.length;

    setTimeout(() => {
      openMovieModal(moviesWithoutRatings[targetIndex]);
      spinning = false;
    }, 5000);
  }

  function openMovieModal(movie: MovieWithRatings) {
    modalMovie = movie;
    modalTitle = movie.title;
    modalPoster = movie.poster_url || "";
    modalResources = movie.resources || "";
    modalMediaType = (movie.media_type as "movie" | "series") || "movie";
    modalSeasons = parseSeriesProgress(movie.series_progress)?.seasons.map((season) => ({ ...season })) ?? [];
    modalProgressSaveError = "";
    modalUserRating = movie.user_rating || 0;
    modalSaving = false;
  }

  function closeMovieModal() {
    modalMovie = null;
    modalSeasons = [];
    modalProgressSaveError = "";
    modalTextarea = null;
  }

  function addModalSeason() {
    if (modalSeasons.length >= MAX_SERIES_SEASONS) return;
    const lastSeason = modalSeasons[modalSeasons.length - 1];
    modalSeasons = [
      ...modalSeasons,
      {
        season: modalSeasons.length + 1,
        episodes: lastSeason?.episodes ?? 10,
        watched: 0,
      },
    ];
    modalProgressSaveError = "";
  }

  function removeModalSeason(index: number) {
    modalSeasons = modalSeasons
      .filter((_, seasonIndex) => seasonIndex !== index)
      .map((season, seasonIndex) => ({ ...season, season: seasonIndex + 1 }));
    modalProgressSaveError = "";
  }

  async function saveMovieUpdates() {
    if (!modalMovie?.id || !repo) return;
    if (modalSeasonsError) return;
    modalSaving = true;
    modalProgressSaveError = "";

    const movieId = modalMovie.id;
    const prevTitle = modalMovie.title;
    const prevPoster = modalMovie.poster_url || "";
    const prevResources = formatLinks(modalMovie.resources || "");
    const prevMediaType = modalMovie.media_type || "movie";
    const prevUserRating = modalMovie.user_rating || 0;
    const prevProgress = parseSeriesProgress(modalMovie.series_progress);
    const nextProgress =
      modalMediaType === "series" && modalSeasons.length > 0
        ? validateSeriesProgress({ seasons: modalSeasons }).value
        : null;
    const progressPayload: SeriesProgress | null =
      modalMediaType === "series" ? nextProgress : null;
    const progressChanged =
      JSON.stringify(progressPayload) !== JSON.stringify(prevProgress);
    let clearedProgress: SeriesProgress | null = null;

    if (modalTitle !== prevTitle) {
      await repo.movieWatchlist.updateTitle(movieId, modalTitle.trim());
    }

    if (modalPoster !== prevPoster) {
      await repo.movieWatchlist.updatePoster(movieId, modalPoster.trim());
    }

    if (modalResources !== prevResources) {
      await repo.movieWatchlist.updateResources(movieId, modalResources.trim());
    }

    if (modalMediaType !== prevMediaType && modalMediaType === "movie" && prevProgress) {
      const { error } = await repo.movieWatchlist.updateSeriesProgress(movieId, null);
      if (error) {
        modalProgressSaveError = "No se pudo limpiar el progreso de la serie. Inténtalo de nuevo.";
        modalSaving = false;
        return;
      }
      clearedProgress = prevProgress;
    }

    if (modalMediaType !== prevMediaType) {
      const { data: updatedMedia, error: mediaTypeError } = await repo.movieWatchlist.updateMediaType(
        movieId,
        modalMediaType,
      );
      if (mediaTypeError || !updatedMedia) {
        if (clearedProgress) {
          await repo.movieWatchlist.updateSeriesProgress(movieId, clearedProgress);
        }
        modalProgressSaveError = "No se pudo guardar el tipo. Inténtalo de nuevo.";
        modalSaving = false;
        return;
      }
    }

    if (modalMediaType === "series" && progressChanged) {
      const { error } = await repo.movieWatchlist.updateSeriesProgress(movieId, progressPayload);
      if (error) {
        modalProgressSaveError = "No se pudo guardar el progreso de la serie. Inténtalo de nuevo.";
        modalSaving = false;
        return;
      }
    }

    if (modalUserRating > 0 && modalUserRating !== prevUserRating) {
      await repo.movieRatings.upsert(movieId, modalUserRating);
    }

    modalSaving = false;
    closeMovieModal();
    await loadData();
  }

  function drawWheel() {
    if (!wheelCanvas) return;
    if (moviesWithoutRatings.length === 0) return;

    const rect = wheelCanvas.getBoundingClientRect();
    const size = Math.max(1, Math.floor(Math.min(rect.width, rect.height)));
    const dpr = window.devicePixelRatio || 1;

    wheelCanvas.width = Math.floor(size * dpr);
    wheelCanvas.height = Math.floor(size * dpr);

    const ctx = wheelCanvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const rootStyles = getComputedStyle(document.documentElement);
    const colors = wheelColorVars
      .map((v) => rootStyles.getPropertyValue(v).trim())
      .filter(Boolean);
    const bg = rootStyles.getPropertyValue("--bg").trim() || "#0f1117";
    const monoFont =
      rootStyles.getPropertyValue("--font-mono").trim() ||
      "ui-monospace, SFMono-Regular, Menlo, monospace";

    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2;
    const segAngle = (Math.PI * 2) / moviesWithoutRatings.length;

    for (let i = 0; i < moviesWithoutRatings.length; i++) {
      const start = -Math.PI / 2 + i * segAngle;
      const end = start + segAngle;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = colors[i % colors.length] || "#73e7bd";
      ctx.fill();
      ctx.strokeStyle = bg;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = bg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 11px ${monoFont}`;

    const labelRadius = radius * 0.45;
    for (let i = 0; i < moviesWithoutRatings.length; i++) {
      const movie = moviesWithoutRatings[i];
      const mid = -Math.PI / 2 + i * segAngle + segAngle / 2;

      const x = cx + Math.cos(mid) * labelRadius;
      const y = cy + Math.sin(mid) * labelRadius;

      const title =
        movie.title.length > 18 ? `${movie.title.slice(0, 16)}…` : movie.title;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(mid);
      ctx.fillText(title, 0, 0);
      ctx.restore();
    }
  }
</script>

<Toast visible={addToast} message={addToastMsg} />

<section class="movie-roulette fade-in">
  <div class="section-header">
    <div>
      <h2 class="section-title">🎬 Películas & Series</h2>
      <span class="section-subtitle">Gira la ruleta y elijan qué ver</span>
    </div>
  </div>

  <div class="media-tabs">
    <button
      class="media-tab"
      class:active={activeTab === "movie"}
      onclick={() => (activeTab = "movie")}
    >
      🎬 Películas
    </button>
    <button
      class="media-tab"
      class:active={activeTab === "series"}
      onclick={() => (activeTab = "series")}
    >
      📺 Series
    </button>
  </div>

  <div class="roulette-layout">
    <div class="wheel-area">
      <div class="wheel-container">
        <span class="wheel-pointer">▼</span>
        {#if moviesWithoutRatings.length > 0}
          <canvas
            class="wheel"
            bind:this={wheelCanvas}
            style="transform: rotate({wheelAngle}deg); transition: transform 4s cubic-bezier(0.17, 0.67, 0.12, 0.99);"
            aria-label="Ruleta de películas"
          ></canvas>
        {:else}
          <div class="wheel-empty">Agrega películas para girar</div>
        {/if}
      </div>

      <button
        class="btn btn-secondary spin-btn"
        onclick={spin}
        disabled={spinning || moviesWithoutRatings.length === 0}
      >
        {spinning ? "Girando…" : "🎡 Girar"}
      </button>
    </div>

    <div class="roulette-sidebar">
      <div class="add-panel card">
        <h4>Agregar {activeTab === "movie" ? "pelis" : "series"}</h4>
        <textarea
          class="md-editor"
          bind:value={addText}
          placeholder={activeTab === "movie"
            ? "Película 1\nPelícula 2\n..."
            : "Serie 1\nSerie 2\n..."}
          rows="5"></textarea>
        <button
          class="btn btn-primary"
          onclick={addMovies}
          disabled={addSaving || !addText.trim()}
        >
          {addSaving ? "…" : "+ Agregar"}
        </button>
      </div>
    </div>
  </div>

  {#if filteredMovies.length > 0}
    {#snippet movieCard(movie: MovieWithRatings)}
      {@const avg = movie.avg_rating || 0}
      {@const isRated = movie.total_ratings && movie.total_ratings > 0}
      {@const progress = movie.media_type === "series"
        ? summarizeSeriesProgress(movie.series_progress)
        : null}
      <button
        type="button"
        class="rating-card card"
        onclick={() => openMovieModal(movie)}
      >
        {#if movie.poster_url}
          <img src={movie.poster_url} alt={movie.title} class="rating-poster" />
        {:else}
          <div class="rating-poster-placeholder">🎬</div>
        {/if}
        <div class="rating-info">
          <div class="rating-title">{movie.title}</div>
          <div class="rating-stars">
            {#if isRated}
              <span class="rating-avg">{avg}</span>
            {:else}
              <span class="rating-avg">—</span>
            {/if}
            {#each [1, 2, 3, 4, 5] as s}
              <span class="star">
                {#if s <= avg}
                  <span class="filled">★</span>
                {:else}
                  <span>☆</span>
                {/if}
              </span>
            {/each}
          </div>
          <div class="rating-partner-stars">
            {#if movie.user_rating}
              <span class="rating-you">Tú: {movie.user_rating}/5</span>
            {/if}
            {#if movie.partner_rating}
              <span class="rating-partner"
                >Pareja: {movie.partner_rating}/5</span
              >
            {/if}
          </div>
          {#if progress}
            <div class="series-progress">
              <div class="series-progress-head">
                <span>{progress.watchedEpisodes}/{progress.totalEpisodes} capítulos</span>
                <span class="series-progress-pct">{progress.percent}%</span>
              </div>
              <div
                class="series-progress-track"
                role="progressbar"
                aria-label={`Progreso de ${movie.title}`}
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={progress.percent}
              >
                <div
                  class="series-progress-fill"
                  style={`width: ${progress.percent}%`}
                ></div>
              </div>
              <div class="series-last-watched">
                {#if progress.lastWatched}
                  Último visto: T{progress.lastWatched.season} E{progress.lastWatched.episode}
                {:else}
                  Sin capítulos vistos
                {/if}
              </div>
            </div>
          {/if}
          {#if movie.resources}
            <div class="md-preview rating-resources">
              {@html renderMd(movie.resources)}
            </div>
          {/if}
        </div>
      </button>
    {/snippet}

    <div class="ratings-section">
      <h3 class="ideas-group-label">
        Pendientes de ver ({moviesWithoutRatings.length})
      </h3>
      {#if moviesWithoutRatings.length > 0}
        <div class="ratings-grid">
          {#each moviesWithoutRatings as movie (movie.id)}
            {@render movieCard(movie)}
          {/each}
        </div>
      {:else}
        <p class="ratings-empty">Nada pendiente por aquí 🎉</p>
      {/if}
    </div>

    {@const ratedMovies = filteredMovies
      .filter((m) => !!m.user_rating)
      .sort(
        (a, b) =>
          (b.user_rating ?? 0) - (a.user_rating ?? 0) ||
          (b.avg_rating || 0) - (a.avg_rating || 0),
      )}
    {#if ratedMovies.length > 0}
      <div class="ratings-section">
        <h3 class="ideas-group-label">Ya calificadas ({ratedMovies.length})</h3>
        <div class="ratings-grid">
          {#each ratedMovies as movie (movie.id)}
            {@render movieCard(movie)}
          {/each}
        </div>
      </div>
    {/if}
  {/if}
</section>

{#if modalMovie}
  <div
    class="modal-backdrop"
    onpointerdown={(e) => {
      if (e.target === e.currentTarget) closeMovieModal();
    }}
    role="presentation"
  >
    <div
      class="modal movie-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Editar película"
    >
      <input
        id="movie-title"
        type="text"
        class="title-input movie-modal-title"
        bind:value={modalTitle}
        placeholder="Título"
      />

      <div class="form-group">
        <label for="movie-media-type">Tipo</label>
        <select id="movie-media-type" bind:value={modalMediaType}>
          <option value="movie">Película</option>
          <option value="series">Serie</option>
        </select>
      </div>

      {#if modalPoster}
        <img
          src={modalPoster}
          alt={modalMovie.title}
          class="rating-modal-poster"
        />
      {:else}
        <div class="rating-poster-placeholder" style="height:150px;">🎬</div>
      {/if}

      <div class="form-group">
        <label for="movie-resources">Recursos</label>
        <textarea
          id="movie-resources"
          class="md-editor"
          bind:this={modalTextarea}
          bind:value={modalResources}
          placeholder="## Recursos&#10;&#10;- enlace1&#10;- enlace2"
          rows="4"></textarea>
      </div>

      <div class="form-group">
        <label for="movie-poster-url">Póster (URL)</label>
        <input
          id="movie-poster-url"
          type="url"
          class="poster-input poster-input-full"
          bind:value={modalPoster}
          placeholder="https://..."
        />
      </div>

      {#if modalMediaType === "series"}
        <div class="series-config">
          <div class="series-config-header">
            <span class="series-config-title">Temporadas y capítulos</span>
            <button
              type="button"
              class="btn btn-secondary series-add-btn"
              onclick={addModalSeason}
              disabled={modalSeasons.length >= MAX_SERIES_SEASONS}
            >
              + Temporada
            </button>
          </div>
          {#if modalSeasons.length === 0}
            <p class="series-config-empty">Sin temporadas configuradas</p>
          {:else}
            <div class="season-rows">
              {#each modalSeasons as season, index (index)}
                <div class="season-row">
                  <span class="season-row-label">T{index + 1}</span>
                  <label class="season-input">
                    <span>Capítulos</span>
                    <input
                      type="number"
                      min="1"
                      max={MAX_SERIES_EPISODES_PER_SEASON}
                      step="1"
                      bind:value={modalSeasons[index].episodes}
                      oninput={() => (modalProgressSaveError = "")}
                    />
                  </label>
                  <label class="season-input">
                    <span>Vistos</span>
                    <input
                      type="number"
                      min="0"
                      max={modalSeasons[index].episodes || 0}
                      step="1"
                      bind:value={modalSeasons[index].watched}
                      oninput={() => (modalProgressSaveError = "")}
                    />
                  </label>
                  <button
                    type="button"
                    class="season-remove-btn"
                    aria-label={`Quitar temporada ${index + 1}`}
                    title="Quitar temporada"
                    onclick={() => removeModalSeason(index)}
                  >
                    ✕
                  </button>
                </div>
              {/each}
            </div>
          {/if}
          {#if modalProgressSummary}
            <div class="series-progress series-modal-progress">
              <div class="series-progress-head">
                <span
                  >{modalProgressSummary.watchedEpisodes}/{modalProgressSummary.totalEpisodes}
                  capítulos</span
                >
                <span class="series-progress-pct"
                  >{modalProgressSummary.percent}%</span
                >
              </div>
              <div
                class="series-progress-track"
                role="progressbar"
                aria-label="Vista previa del progreso"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={modalProgressSummary.percent}
              >
                <div
                  class="series-progress-fill"
                  style={`width: ${modalProgressSummary.percent}%`}
                ></div>
              </div>
              <div class="series-last-watched">
                {#if modalProgressSummary.lastWatched}
                  Último visto: T{modalProgressSummary.lastWatched.season} E{modalProgressSummary.lastWatched.episode}
                {:else}
                  Sin capítulos vistos
                {/if}
              </div>
            </div>
          {/if}
          {#if modalSeasonsError}
            <p class="series-progress-error" role="alert">
              {modalSeasonsError}
            </p>
          {/if}
        </div>
      {/if}

      {#if modalProgressSaveError}
        <p class="series-progress-error" role="alert">
          {modalProgressSaveError}
        </p>
      {/if}

      <div class="movie-modal-rating">
        <div class="star-picker">
          {#each [1, 2, 3, 4, 5] as s}
            <button
              type="button"
              class="star-btn"
              class:filled={s <= modalUserRating}
              onclick={() => (modalUserRating = s)}
              aria-label={`${s} estrellas`}
            >
              ★
            </button>
          {/each}
          <span class="star-label"
            >{modalUserRating > 0
              ? `${modalUserRating}/5`
              : "Sin calificar"}</span
          >
        </div>

        <div class="rating-partner-stars">
          {#if modalMovie.total_ratings && modalMovie.total_ratings > 0}
            <span class="rating-avg">Media: {modalMovie.avg_rating}/5</span>
          {/if}
          {#if modalMovie.partner_rating}
            <span class="rating-partner"
              >Pareja: {modalMovie.partner_rating}⭐</span
            >
          {/if}
        </div>
      </div>

      <div class="form-actions">
        <button
          type="button"
          class="btn btn-danger"
          onclick={() => {
            void deleteMovie(modalMovie!.id!);
            closeMovieModal();
          }}
          disabled={modalSaving}
        >
          Eliminar
        </button>
        <div style="flex:1"></div>
        <button
          type="button"
          class="btn btn-secondary"
          onclick={closeMovieModal}
          disabled={modalSaving}>Cancelar</button
        >
        <button
          type="button"
          class="btn btn-primary"
          onclick={saveMovieUpdates}
          disabled={modalSaving || !!modalSeasonsError}
        >
          {modalSaving ? "…" : "Guardar"}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .movie-roulette {
    max-width: inherit;
  }

  .media-tabs {
    display: flex;
    gap: 4px;
    background: var(--bg2);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: 4px;
    margin-bottom: 20px;
    width: fit-content;
  }

  .media-tab {
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text3);
    transition: all var(--transition);
    border: none;
    background: none;
    cursor: pointer;
  }

  .media-tab.active {
    background: var(--surface2);
    color: var(--text);
  }

  .media-tab:hover:not(.active) {
    background: var(--surface);
    color: var(--text2);
  }

  .roulette-layout {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: 24px;
    align-items: start;
    margin-bottom: 28px;
  }

  .wheel-area {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
  }

  .wheel-container {
    position: relative;
    width: 400px;
    height: 400px;
    max-width: 80dvw;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .wheel-pointer {
    position: absolute;
    top: -8px;
    left: 50%;
    transform: translateX(-50%);
    font-size: 28px;
    color: var(--accent);
    z-index: 2;
    text-shadow: 0 5px 15px rgba(255, 255, 255, 0.5);
  }

  .wheel {
    width: 350px;
    height: 350px;
    max-width: 80dvw;
    border-radius: 50%;
    box-shadow:
      0 4px 24px color-mix(in srgb, var(--accent-green) 20%, transparent),
      inset 0 0 0 4px var(--bg);
    position: relative;
    overflow: hidden;
    display: block;
    background: transparent;
  }

  .wheel-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 300px;
    height: 300px;
    border-radius: 50%;
    background: var(--surface);
    border: 2px dashed var(--border);
    font-size: 13px;
    color: var(--text3);
    font-family: var(--font-mono);
    text-align: center;
    padding: 20px;
  }

  .spin-btn {
    font-size: 18px;
    padding: 12px 32px;
    border-radius: 999px;
  }

  .roulette-sidebar {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .add-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .add-panel h4 {
    font-size: 13px;
    font-weight: 700;
    font-family: var(--font-mono);
    color: var(--text2);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin: 0;
  }

  .title-input {
    width: min-content;
    padding: 0px 8px;
    border: none;
    border-width: 0;
    box-shadow: none;
  }

  .poster-input {
    font-size: 12px;
    padding: 4px 8px;
  }

  .poster-input-full {
    width: 100%;
  }

  .ideas-group-label {
    font-size: 13px;
    font-weight: 700;
    color: var(--text2);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-family: var(--font-mono);
    margin-bottom: 12px;
    margin-top: 8px;
  }

  .ratings-empty {
    color: var(--text3);
    font-size: 13px;
    margin: 0 0 8px;
  }

  .ratings-section {
    margin-top: 32px;
  }

  .ratings-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 14px;
  }

  .rating-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    cursor: pointer;
    text-align: left;
    transition: all var(--transition);
    border: 1px solid var(--border);
    padding: 0;
  }

  .rating-card:hover {
    border-color: var(--accent-yellow);
    transform: translateY(-2px);
  }

  .rating-poster {
    width: 100%;
    height: 315px;
    object-fit: cover;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  }

  .rating-poster-placeholder {
    width: 100%;
    height: 315px;
    background: var(--bg2);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 40px;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  }

  .rating-info {
    padding: 10px 12px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .rating-title {
    font-size: 13px;
    font-weight: 700;
    color: var(--text);
    font-family: var(--font-display);
  }

  .rating-stars {
    display: flex;
    align-items: center;
    justify-content: end;
    gap: 10px;
  }

  .star {
    font-size: 25px;
    color: var(--accent-purple);
  }

  .star .filled {
    color: var(--accent-yellow);
  }

  .rating-avg {
    font-size: 12px;
    font-weight: 800;
    color: var(--text);
    font-family: var(--font-mono);
    margin-left: 6px;
  }

  .rating-partner-stars {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 12px;
    font-weight: 600;
    font-family: var(--font-mono);
  }

  .rating-you {
    color: var(--text2);
  }
  .rating-partner {
    color: var(--accent-orange);
  }

  .series-progress {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin-top: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
  }

  .series-progress-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 11px;
    color: var(--text2);
    font-family: var(--font-mono);
  }

  .series-progress-pct {
    color: var(--accent-yellow);
    font-weight: 700;
  }

  .series-progress-track {
    width: 100%;
    height: 5px;
    border-radius: 999px;
    background: var(--bg3);
    overflow: hidden;
  }

  .series-progress-fill {
    height: 100%;
    border-radius: inherit;
    background: var(--accent-green);
    transition: width var(--transition);
  }

  .series-last-watched {
    font-size: 10px;
    color: var(--text3);
    font-family: var(--font-mono);
    line-height: 1.4;
  }

  .series-config {
    margin-bottom: 16px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg);
  }

  .series-config-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 10px;
  }

  .series-config-title {
    font-size: 12px;
    font-weight: 600;
    color: var(--text2);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-family: var(--font-mono);
  }

  .series-add-btn {
    padding: 5px 10px;
    font-size: 11px;
    white-space: nowrap;
  }

  .series-config-empty {
    margin: 0;
    font-size: 11px;
    color: var(--text3);
    font-family: var(--font-mono);
  }

  .season-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .season-row {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) minmax(0, 1fr) 28px;
    gap: 8px;
    align-items: end;
  }

  .season-row-label {
    padding-bottom: 7px;
    font-size: 12px;
    font-weight: 700;
    color: var(--text);
    font-family: var(--font-mono);
  }

  .season-input {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    margin: 0;
    font-size: 10px;
    font-weight: 600;
    color: var(--text3);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-family: var(--font-mono);
  }

  .season-input input {
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    font-size: 12px;
  }

  .season-remove-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 32px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg3);
    color: var(--text3);
    cursor: pointer;
    transition: all var(--transition);
  }

  .season-remove-btn:hover {
    border-color: var(--accent-red);
    color: var(--accent-red);
  }

  .series-modal-progress {
    margin-top: 10px;
  }

  .series-progress-error {
    margin: 10px 0 0;
    font-size: 11px;
    color: var(--accent-red);
    font-family: var(--font-mono);
    line-height: 1.4;
  }

  .rating-resources {
    font-size: 12px;
    max-height: 20px;
    overflow: hidden;
    margin-top: 4px;
  }

  .star-picker {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 20px;
  }

  .star-btn {
    font-size: 32px;
    background: none;
    border: none;
    cursor: pointer;
    color: var(--border);
    transition: color var(--transition);
    padding: 0;
    line-height: 1;
  }

  .star-btn.filled {
    color: var(--accent-yellow);
  }
  .star-btn:hover {
    color: var(--accent-yellow);
  }
  @media (hover: hover) and (pointer: fine) {
    .star-btn:hover {
      color: var(--accent-yellow);
    }
  }

  .star-label {
    font-size: 14px;
    font-family: var(--font-mono);
    color: var(--text3);
    margin-left: 8px;
  }

  .rating-modal-poster {
    width: 100px;
    height: 150px;
    object-fit: cover;
    border-radius: var(--radius);
    margin: 0 auto 16px;
    display: block;
  }

  .md-editor {
    width: 100%;
    background: var(--bg2);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    color: var(--text);
    padding: 12px;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
    resize: vertical;
  }

  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 50;
    padding: 20px;
  }

  .modal {
    background: var(--bg2);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: 28px;
    max-width: 440px;
    width: 100%;
    position: relative;
  }

  .movie-modal {
    max-width: 520px;
  }

  .movie-modal-title {
    margin: 0 0 14px;
    font-size: 18px;
    font-weight: 800;
    font-family: var(--font-display);
    color: var(--text);
    width: inherit;
  }

  .movie-modal-rating {
    margin-top: 6px;
  }
  .movie-modal-rating .star-picker {
    margin-bottom: 10px;
  }

  .form-actions {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    margin-top: 16px;
  }

  @media (max-width: 700px) {
    .roulette-layout {
      grid-template-columns: 1fr;
    }
    .ratings-grid {
      grid-template-columns: 1fr;
    }
    .wheel {
      width: 260px;
      height: 260px;
    }
    .wheel-container {
      width: 280px;
      height: 280px;
    }
  }
</style>
