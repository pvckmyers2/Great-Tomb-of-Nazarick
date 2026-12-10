-- Skema state web app Nazarick. Jalankan sekali di Supabase SQL Editor.
-- Satu baris: state grup + checkpoint rantai + ARSIP/TUGAS/PROGRES
-- (clientState) + cookie anggota TERENKRIPSI (AES-256-GCM, kunci env
-- NAZARICK_STATE_KEY di Vercel). Akses hanya service-role dari server;
-- RLS aktif tanpa policy = anon/authenticated tidak bisa membaca.
create table if not exists public.nazarick_web_state (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.nazarick_web_state enable row level security;
revoke all on public.nazarick_web_state from anon, authenticated;
grant select, insert, update on public.nazarick_web_state to service_role;
