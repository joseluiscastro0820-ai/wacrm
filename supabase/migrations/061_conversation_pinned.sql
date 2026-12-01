-- Chats fijados: una conversación fijada se mantiene arriba de la lista.
-- Compartido por toda la cuenta (cualquier miembro puede fijar/desfijar).
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz;
