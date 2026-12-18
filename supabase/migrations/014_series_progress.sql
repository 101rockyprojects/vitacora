CREATE OR REPLACE FUNCTION vitacora.is_valid_series_progress(data JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  season_item JSONB;
  season_index INTEGER := 0;
  season_number INTEGER;
  episodes_count INTEGER;
  watched_count INTEGER;
BEGIN
  IF data IS NULL THEN
    RETURN TRUE;
  END IF;

  IF jsonb_typeof(data) <> 'object' THEN
    RETURN FALSE;
  END IF;

  IF (SELECT count(*) FROM jsonb_object_keys(data)) <> 1
    OR NOT (data ? 'seasons') THEN
    RETURN FALSE;
  END IF;

  IF jsonb_typeof(data->'seasons') <> 'array' THEN
    RETURN FALSE;
  END IF;

  IF jsonb_array_length(data->'seasons') NOT BETWEEN 1 AND 100 THEN
    RETURN FALSE;
  END IF;

  FOR season_item IN SELECT value FROM jsonb_array_elements(data->'seasons') LOOP
    season_index := season_index + 1;

    IF jsonb_typeof(season_item) <> 'object' THEN
      RETURN FALSE;
    END IF;

    IF (SELECT count(*) FROM jsonb_object_keys(season_item)) <> 3
      OR NOT (
        season_item ? 'season'
        AND season_item ? 'episodes'
        AND season_item ? 'watched'
      ) THEN
      RETURN FALSE;
    END IF;

    IF jsonb_typeof(season_item->'season') <> 'number'
      OR jsonb_typeof(season_item->'episodes') <> 'number'
      OR jsonb_typeof(season_item->'watched') <> 'number' THEN
      RETURN FALSE;
    END IF;

    IF (season_item->>'season') !~ '^[1-9][0-9]{0,2}$'
      OR (season_item->>'episodes') !~ '^[1-9][0-9]{0,3}$'
      OR (season_item->>'watched') !~ '^(0|[1-9][0-9]{0,3})$' THEN
      RETURN FALSE;
    END IF;

    season_number := (season_item->>'season')::INTEGER;
    episodes_count := (season_item->>'episodes')::INTEGER;
    watched_count := (season_item->>'watched')::INTEGER;

    IF season_number <> season_index
      OR episodes_count > 1000
      OR watched_count > episodes_count THEN
      RETURN FALSE;
    END IF;
  END LOOP;

  RETURN TRUE;
END;
$$;

ALTER TABLE vitacora.movie_watchlist
  ADD COLUMN IF NOT EXISTS series_progress JSONB;

ALTER TABLE vitacora.movie_watchlist
  DROP CONSTRAINT IF EXISTS movie_watchlist_series_progress_valid;

ALTER TABLE vitacora.movie_watchlist
  ADD CONSTRAINT movie_watchlist_series_progress_valid
  CHECK (
    vitacora.is_valid_series_progress(series_progress)
    AND (series_progress IS NULL OR media_type = 'series')
  );

DROP VIEW IF EXISTS vitacora.movie_watchlist_with_ratings;

CREATE OR REPLACE VIEW vitacora.movie_watchlist_with_ratings
WITH (security_invoker = true)
AS
SELECT
  mw.id,
  mw.added_by,
  mw.title,
  mw.poster_url,
  mw.resources,
  mw.media_type,
  mw.series_progress,
  mw.created_at,
  (AVG(mr.rating)::float8) AS avg_rating,
  (COUNT(mr.rating)::int) AS total_ratings,
  (MAX(mr.rating) FILTER (WHERE mr.user_id = auth.uid()))::int AS user_rating,
  (
    MAX(mr.rating) FILTER (
      WHERE mr.user_id = (
        SELECT pr.partner_id
        FROM vitacora.partner_relations pr
        WHERE pr.user_id = auth.uid()
        LIMIT 1
      )
    )
  )::int AS partner_rating
FROM vitacora.movie_watchlist mw
LEFT JOIN vitacora.movie_ratings mr
  ON mr.movie_id = mw.id
GROUP BY mw.id;

CREATE OR REPLACE FUNCTION vitacora.update_series_progress(
  p_movie_id UUID,
  p_progress JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT vitacora.is_valid_series_progress(p_progress) THEN
    RAISE EXCEPTION 'Invalid series progress' USING ERRCODE = '22023';
  END IF;

  UPDATE vitacora.movie_watchlist
  SET series_progress = p_progress
  WHERE id = p_movie_id
    AND media_type = 'series'
    AND (
      added_by = auth.uid()
      OR added_by = (
        SELECT pr.partner_id
        FROM vitacora.partner_relations pr
        WHERE pr.user_id = auth.uid()
        LIMIT 1
      )
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Series not found or not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION vitacora.update_series_progress(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vitacora.update_series_progress(UUID, JSONB) TO authenticated;
