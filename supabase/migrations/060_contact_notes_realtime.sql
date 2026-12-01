-- Notas internas en tiempo real dentro del hilo de la conversación.
-- La tabla contact_notes ya tiene RLS; solo se agrega a la publicación.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'contact_notes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.contact_notes;
  END IF;
END $$;
