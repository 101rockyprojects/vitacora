import type { SeriesProgress, SeriesSeasonProgress } from '$lib/types';

export const MAX_SERIES_SEASONS = 100;
export const MAX_SERIES_EPISODES_PER_SEASON = 1000;

export interface SeriesProgressValidation {
  value: SeriesProgress | null;
  error: string | null;
}

export interface SeriesProgressSummary {
  totalEpisodes: number;
  watchedEpisodes: number;
  percent: number;
  lastWatched: { season: number; episode: number } | null;
  completed: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(record: Record<string, unknown>, expected: string[]): boolean {
  const keys = Object.keys(record);
  return keys.length === expected.length && expected.every((key) => key in record);
}

export function validateSeriesProgress(value: unknown): SeriesProgressValidation {
  if (value === null || value === undefined) {
    return { value: null, error: null };
  }

  if (!isRecord(value) || !hasExactKeys(value, ['seasons']) || !Array.isArray(value.seasons)) {
    return { value: null, error: 'El progreso de la serie no tiene un formato válido' };
  }

  const seasons = value.seasons;
  if (seasons.length === 0) {
    return { value: null, error: 'Agrega al menos una temporada' };
  }

  if (seasons.length > MAX_SERIES_SEASONS) {
    return { value: null, error: `No se permiten más de ${MAX_SERIES_SEASONS} temporadas` };
  }

  const normalized: SeriesSeasonProgress[] = [];

  for (let index = 0; index < seasons.length; index++) {
    const rawSeason = seasons[index];
    if (
      !isRecord(rawSeason) ||
      !hasExactKeys(rawSeason, ['season', 'episodes', 'watched'])
    ) {
      return { value: null, error: `La temporada ${index + 1} tiene un formato inválido` };
    }

    const { season, episodes, watched } = rawSeason;

    if (typeof season !== 'number' || !Number.isInteger(season) || season !== index + 1) {
      return { value: null, error: `La temporada ${index + 1} debe estar numerada en orden` };
    }

    if (
      typeof episodes !== 'number' ||
      !Number.isInteger(episodes) ||
      episodes < 1 ||
      episodes > MAX_SERIES_EPISODES_PER_SEASON
    ) {
      return {
        value: null,
        error: `La temporada ${index + 1} debe tener entre 1 y ${MAX_SERIES_EPISODES_PER_SEASON} capítulos`
      };
    }

    if (
      typeof watched !== 'number' ||
      !Number.isInteger(watched) ||
      watched < 0 ||
      watched > episodes
    ) {
      return {
        value: null,
        error: `Los capítulos vistos de la temporada ${index + 1} deben estar entre 0 y ${episodes}`
      };
    }

    normalized.push({ season, episodes, watched });
  }

  return { value: { seasons: normalized }, error: null };
}

export function parseSeriesProgress(value: unknown): SeriesProgress | null {
  return validateSeriesProgress(value).value;
}

export function summarizeSeriesProgress(value: unknown): SeriesProgressSummary | null {
  const progress = parseSeriesProgress(value);
  if (!progress) return null;

  let totalEpisodes = 0;
  let watchedEpisodes = 0;
  let lastWatched: SeriesProgressSummary['lastWatched'] = null;

  for (const season of progress.seasons) {
    totalEpisodes += season.episodes;
    watchedEpisodes += season.watched;
    if (season.watched > 0) {
      lastWatched = { season: season.season, episode: season.watched };
    }
  }

  const percent = totalEpisodes > 0
    ? Math.min(100, Math.max(0, Math.round((watchedEpisodes / totalEpisodes) * 100)))
    : 0;

  return {
    totalEpisodes,
    watchedEpisodes,
    percent,
    lastWatched,
    completed: totalEpisodes > 0 && watchedEpisodes >= totalEpisodes
  };
}
