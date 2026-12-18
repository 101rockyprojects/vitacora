-- Máquina del tiempo: cápsulas privadas para parejas
CREATE TABLE IF NOT EXISTS vitacora.time_machines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '',
  start_date DATE NOT NULL,
  seal_date DATE NOT NULL,
  open_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT time_machines_dates_check CHECK (start_date < seal_date AND seal_date < open_date),
  CONSTRAINT time_machines_partner_check CHECK (created_by <> partner_id)
);

ALTER TABLE vitacora.time_machines ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION vitacora.tm_phase(m_id UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE
    WHEN CURRENT_DATE < tm.start_date THEN 'upcoming'
    WHEN CURRENT_DATE < tm.seal_date THEN 'editable'
    WHEN CURRENT_DATE < tm.open_date THEN 'sealed'
    ELSE 'opened'
  END
  FROM vitacora.time_machines tm
  WHERE tm.id = m_id
    AND auth.uid() IN (tm.created_by, tm.partner_id)
$$;

REVOKE EXECUTE ON FUNCTION vitacora.tm_phase(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vitacora.tm_phase(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION vitacora.tm_lock_dates()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.start_date <> OLD.start_date
     OR NEW.seal_date <> OLD.seal_date
     OR NEW.open_date <> OLD.open_date
     OR NEW.created_by <> OLD.created_by
     OR NEW.partner_id <> OLD.partner_id THEN
    RAISE EXCEPTION 'Las fechas y participantes de la máquina del tiempo no se pueden modificar';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS time_machines_lock_dates ON vitacora.time_machines;
CREATE TRIGGER time_machines_lock_dates
  BEFORE UPDATE ON vitacora.time_machines
  FOR EACH ROW EXECUTE FUNCTION vitacora.tm_lock_dates();

CREATE POLICY "time_machines_select_participant" ON vitacora.time_machines
  FOR SELECT TO authenticated
  USING (auth.uid() IN (created_by, partner_id));

CREATE POLICY "time_machines_insert_own" ON vitacora.time_machines
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = created_by
    AND EXISTS (
      SELECT 1 FROM vitacora.partner_relations pr
      WHERE pr.user_id = auth.uid() AND pr.partner_id = time_machines.partner_id
    )
  );

CREATE POLICY "time_machines_update_participant" ON vitacora.time_machines
  FOR UPDATE TO authenticated
  USING (auth.uid() IN (created_by, partner_id) AND CURRENT_DATE < seal_date)
  WITH CHECK (auth.uid() IN (created_by, partner_id) AND CURRENT_DATE < seal_date);

CREATE POLICY "time_machines_delete_participant" ON vitacora.time_machines
  FOR DELETE TO authenticated
  USING (auth.uid() IN (created_by, partner_id) AND CURRENT_DATE < seal_date);

-- Preguntas anónimas: no se almacena autor
CREATE TABLE IF NOT EXISTS vitacora.time_machine_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id UUID NOT NULL REFERENCES vitacora.time_machines(id) ON DELETE CASCADE,
  question TEXT NOT NULL CHECK (char_length(btrim(question)) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE vitacora.time_machine_questions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "time_machine_questions_select_visible" ON vitacora.time_machine_questions
  FOR SELECT TO authenticated
  USING (vitacora.tm_phase(machine_id) IN ('editable', 'opened'));

CREATE POLICY "time_machine_questions_insert_editable" ON vitacora.time_machine_questions
  FOR INSERT TO authenticated
  WITH CHECK (vitacora.tm_phase(machine_id) = 'editable');

CREATE POLICY "time_machine_questions_delete_editable" ON vitacora.time_machine_questions
  FOR DELETE TO authenticated
  USING (vitacora.tm_phase(machine_id) = 'editable');

CREATE TABLE IF NOT EXISTS vitacora.time_machine_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES vitacora.time_machine_questions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  answer TEXT NOT NULL CHECK (char_length(btrim(answer)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (question_id, user_id)
);

ALTER TABLE vitacora.time_machine_answers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "time_machine_answers_select_own_or_opened" ON vitacora.time_machine_answers
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM vitacora.time_machine_questions q
      WHERE q.id = time_machine_answers.question_id
        AND (
          vitacora.tm_phase(q.machine_id) = 'opened'
          OR (
            vitacora.tm_phase(q.machine_id) = 'editable'
            AND time_machine_answers.user_id = auth.uid()
          )
        )
    )
  );

CREATE POLICY "time_machine_answers_insert_editable" ON vitacora.time_machine_answers
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM vitacora.time_machine_questions q
      WHERE q.id = time_machine_answers.question_id
        AND vitacora.tm_phase(q.machine_id) = 'editable'
    )
  );

CREATE POLICY "time_machine_answers_update_editable" ON vitacora.time_machine_answers
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM vitacora.time_machine_questions q
      WHERE q.id = time_machine_answers.question_id
        AND vitacora.tm_phase(q.machine_id) = 'editable'
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM vitacora.time_machine_questions q
      WHERE q.id = time_machine_answers.question_id
        AND vitacora.tm_phase(q.machine_id) = 'editable'
    )
  );

CREATE POLICY "time_machine_answers_delete_editable" ON vitacora.time_machine_answers
  FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM vitacora.time_machine_questions q
      WHERE q.id = time_machine_answers.question_id
        AND vitacora.tm_phase(q.machine_id) = 'editable'
    )
  );

CREATE TABLE IF NOT EXISTS vitacora.time_machine_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id UUID NOT NULL REFERENCES vitacora.time_machines(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('photo', 'video')),
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE vitacora.time_machine_media ENABLE ROW LEVEL SECURITY;

CREATE POLICY "time_machine_media_select_own_or_opened" ON vitacora.time_machine_media
  FOR SELECT TO authenticated
  USING (
    vitacora.tm_phase(machine_id) = 'opened'
    OR (vitacora.tm_phase(machine_id) = 'editable' AND user_id = auth.uid())
  );

CREATE POLICY "time_machine_media_insert_editable" ON vitacora.time_machine_media
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable');

CREATE POLICY "time_machine_media_update_editable" ON vitacora.time_machine_media
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable')
  WITH CHECK (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable');

CREATE POLICY "time_machine_media_delete_editable" ON vitacora.time_machine_media
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable');

CREATE TABLE IF NOT EXISTS vitacora.time_machine_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id UUID NOT NULL REFERENCES vitacora.time_machines(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  url TEXT NOT NULL CHECK (char_length(btrim(url)) BETWEEN 1 AND 2048),
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  og_image TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE vitacora.time_machine_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "time_machine_links_select_own_or_opened" ON vitacora.time_machine_links
  FOR SELECT TO authenticated
  USING (
    vitacora.tm_phase(machine_id) = 'opened'
    OR (vitacora.tm_phase(machine_id) = 'editable' AND user_id = auth.uid())
  );

CREATE POLICY "time_machine_links_insert_editable" ON vitacora.time_machine_links
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable');

CREATE POLICY "time_machine_links_update_editable" ON vitacora.time_machine_links
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable')
  WITH CHECK (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable');

CREATE POLICY "time_machine_links_delete_editable" ON vitacora.time_machine_links
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND vitacora.tm_phase(machine_id) = 'editable');

CREATE INDEX IF NOT EXISTS time_machines_participants_idx
  ON vitacora.time_machines(created_by, partner_id);
CREATE INDEX IF NOT EXISTS time_machine_questions_machine_idx
  ON vitacora.time_machine_questions(machine_id);
CREATE INDEX IF NOT EXISTS time_machine_answers_question_idx
  ON vitacora.time_machine_answers(question_id);
CREATE INDEX IF NOT EXISTS time_machine_media_machine_idx
  ON vitacora.time_machine_media(machine_id);
CREATE INDEX IF NOT EXISTS time_machine_links_machine_idx
  ON vitacora.time_machine_links(machine_id);

-- Storage privado: {machine_id}/{user_id}/{uuid}.{webp|webm}
CREATE OR REPLACE FUNCTION vitacora.tm_storage_phase(object_name TEXT)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT vitacora.tm_phase(
    CASE
      WHEN split_part(object_name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      THEN split_part(object_name, '/', 1)::uuid
      ELSE NULL
    END
  )
$$;

REVOKE EXECUTE ON FUNCTION vitacora.tm_storage_phase(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vitacora.tm_storage_phase(TEXT) TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('time-machine', 'time-machine', false, 12582912, ARRAY['image/webp', 'video/webm'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "time_machine_storage_select_own_editable" ON storage.objects;
CREATE POLICY "time_machine_storage_select_own_editable" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'time-machine'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND vitacora.tm_storage_phase(name) = 'editable'
  );

DROP POLICY IF EXISTS "time_machine_storage_select_opened" ON storage.objects;
CREATE POLICY "time_machine_storage_select_opened" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'time-machine'
    AND vitacora.tm_storage_phase(name) = 'opened'
  );

DROP POLICY IF EXISTS "time_machine_storage_insert_own_editable" ON storage.objects;
CREATE POLICY "time_machine_storage_insert_own_editable" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'time-machine'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND vitacora.tm_storage_phase(name) = 'editable'
  );

DROP POLICY IF EXISTS "time_machine_storage_update_own_editable" ON storage.objects;
CREATE POLICY "time_machine_storage_update_own_editable" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'time-machine'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND vitacora.tm_storage_phase(name) = 'editable'
  );

DROP POLICY IF EXISTS "time_machine_storage_delete_own_editable" ON storage.objects;
CREATE POLICY "time_machine_storage_delete_own_editable" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'time-machine'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND vitacora.tm_storage_phase(name) = 'editable'
  );
