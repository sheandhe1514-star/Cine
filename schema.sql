-- =====================================================================
-- CINEMA BETE · Supabase ዳታቤዝ (አንድ ጊዜ ብቻ)
-- Supabase ዳሽቦርድ → SQL Editor → New query → ይህን በሙሉ ለጥፈው "Run" ይጫኑ።
-- =====================================================================

-- 1) ፊልሞች (ሁሉም ሰው ማየት ይችላል) -------------------------------------
create table if not exists public.movies (
  id           bigint primary key,
  title        text   not null,
  genre        text   not null default 'ድራማ',
  year         int,
  duration_min int    not null default 90,
  age          text   default '13+',
  synopsis     text   default '',
  cast_names   text   default '',
  type         text   not null default 'm' check (type in ('m','s','k')),   -- m=ፊልም, s=ተከታታይ, k=ልጆች
  origin       text   not null default 'e' check (origin in ('e','h','b')), -- e=ኢትዮጵያ, h=ሆሊውድ, b=ቦሊውድ
  poster_url   text,
  color1       text   default '#0d3322',
  color2       text   default '#020805',
  premium      boolean not null default false,  -- true = የአባልነት ክፍያ ያስፈልገዋል
  featured     int    not null default 0,
  created_at   timestamptz not null default now()
);
alter table public.movies enable row level security;
drop policy if exists "movies are public" on public.movies;
create policy "movies are public" on public.movies for select to anon, authenticated using (true);

-- 2) የቪዲዮ አድራሻዎች (ነጻ ፊልም ለሁሉም፣ ልዩ ፊልም ለተመዝጋቢዎች ብቻ) ---------------
create table if not exists public.movie_videos (
  movie_id  bigint primary key references public.movies(id) on delete cascade,
  video_url text not null          -- MP4 ወይም HLS (.m3u8) — ለምሳሌ Bunny.net Stream
);
alter table public.movie_videos enable row level security;

-- 3) አባልነት (ክፍያ) — መጻፍ የሚችለው የክፍያ ሰርቨሩ (service_role) ብቻ ------------
create table if not exists public.subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  plan       text not null,
  status     text not null default 'pending' check (status in ('pending','active','failed','expired')),
  amount     numeric not null,
  currency   text not null default 'ETB',
  tx_ref     text not null unique,
  starts_at  timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_user_idx on public.subscriptions(user_id, status, expires_at desc);
alter table public.subscriptions enable row level security;
drop policy if exists "read own subscriptions" on public.subscriptions;
create policy "read own subscriptions" on public.subscriptions for select to authenticated using (auth.uid() = user_id);
-- (insert/update/delete ፖሊሲ ሆን ብለን አልፈጠርንም — ተጠቃሚዎች ራሳቸውን "አባል" ማድረግ አይችሉም)

create or replace function public.has_active_sub() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.subscriptions s
                 where s.user_id = auth.uid() and s.status = 'active' and s.expires_at > now());
$$;

drop policy if exists "videos: free or subscribed" on public.movie_videos;
create policy "videos: free or subscribed" on public.movie_videos for select to anon, authenticated
using (
  exists (select 1 from public.movies m where m.id = movie_id and not m.premium)
  or (auth.uid() is not null and public.has_active_sub())
);

-- 4) አሁን ያሉ 14 ናሙና ፊልሞች (ሙከራ) ---------------------------------------
insert into public.movies (id,title,genre,year,duration_min,age,synopsis,cast_names,type,origin,color1,color2,premium,featured) values
  (1, 'የጥላ ምስጢር', 'ትሪለር', 2024, 112, '13+', 'በአዲስ አበባ ሌሊት የጠፋ ደብዳቤ ጉዳይ ሁለት ጓደኛሞችን ወደ አደገኛ ፍለጋ ይመራቸዋል።', 'ሰላም ተስፋዬ፣ ዳዊት ብርሃኑ', 'm', 'e', '#3a0d14', '#0b0b0f', false, 1),
  (2, 'የቡና ሰዓት', 'ኮሜዲ', 2023, 98, 'ለሁሉም', 'አንዲት የቡና ቤት ባለቤት በአንድ ቀን ሶስት ያልተጠበቁ እንግዶችን ታስተናግዳለች።', 'ማህሌት አበበ፣ ኪሩቤል ታደሰ', 'm', 'e', '#6b3a0a', '#1c1209', false, 1),
  (3, 'ድንበር', 'አክሽን', 2024, 124, '18+', 'የቀድሞ ወታደር የጠፋችውን ልጁን ለመፈለግ ድንበር ይሻገራል።', 'ዮናስ ገብረ፣ ሜሮን ሃይሌ', 'm', 'e', '#0e2a47', '#07090f', false, 1),
  (4, 'ሀገሬ ፍቅር', 'ድራማ', 2022, 105, '13+', 'ከውጭ የተመለሱ ሁለት ወጣቶች በትውልድ መንደራቸው እውነተኛ ፍቅር ያገኛሉ።', 'ሊያ ዳንኤል፣ ብሩክ ሰለሞን', 's', 'e', '#4a1038', '#120712', false, 0),
  (5, 'የሌሊት ባቡር', 'ትሪለር', 2023, 101, '18+', 'ወደ ድሬዳዋ በሚጓዝ ባቡር ላይ አንድ ተሳፋሪ ጠፍቷል።', 'ታሪኩ ወልዴ፣ ሩት ካሳ', 's', 'e', '#123b2e', '#050c09', false, 0),
  (6, 'ሠርግ በሳምንት', 'ኮሜዲ', 2024, 93, 'ለሁሉም', 'ሠርግ ሊደረግ ሰባት ቀን ሲቀረው ሁሉም ነገር ይበላሻል።', 'ፍቅርተ አለሙ፣ ናሆም በቀለ', 'm', 'e', '#7a5a00', '#1a1300', false, 0),
  (7, 'አባይ ዳር', 'ድራማ', 2021, 130, 'ለሁሉም', 'በአባይ ዳር የሚኖር ቤተሰብ ለመሬታቸው የሚያደርጉት ትግል።', 'አቶ ግርማ ዘለቀ፣ ቤዛ ሙሉ', 's', 'e', '#0a4a52', '#05181b', false, 0),
  (8, 'ብረት', 'አክሽን', 2023, 109, '13+', 'በከተማ ዳርቻ የሚደረግ የመኪና ውድድር ወደ ወንጀል ይለወጣል።', 'አለማየሁ ንጉሴ፣ ሄለን ታደሰ', 'm', 'e', '#3b3b44', '#0a0a0d', false, 0),
  (9, 'ትንሹ አንበሳ', 'ልጆች', 2024, 84, 'ለሁሉም', 'አንዲት ትንሽ አንበሳ ጓደኞቿን ለመፈለግ ወደ ጫካ ትገባለች።', 'ድምጽ፡ ሄቨን ተስፋዬ', 'k', 'e', '#0f5d3a', '#06180f', false, 0),
  (10, 'ፊደል ዘፈኖች', 'ልጆች', 2025, 35, 'ለሁሉም', 'ፊደላትን እና ቁጥሮችን በዘፈን ይማሩ።', 'ድምጽ፡ ልጆች መዘምራን', 'k', 'e', '#a3236b', '#240a1a', false, 0),
  (11, 'የፍቅር ዳንስ', 'ድራማ', 2025, 148, '13+', 'በሙምባይ የሚኖሩ ሁለት ዳንሰኞች በሠርግ ወቅት ይገናኛሉ።', 'ቦሊውድ ናሙና', 's', 'b', '#8a1c4a', '#1e0612', false, 0),
  (12, 'ጀግና ራጃ', 'አክሽን', 2024, 156, '13+', 'አንድ ወጣት የመንደሩን ሰዎች ከአጭበርባሪ ነጋዴ ይታደጋል።', 'ቦሊውድ ናሙና', 'm', 'b', '#9a4a00', '#1c0d00', false, 0),
  (13, 'ሰማያዊ ከተማ', 'ትሪለር', 2025, 118, '13+', 'መርማሪዋ በኒው ዮርክ ተከታታይ ዝርፊያዎችን ትከታተላለች።', 'ሆሊውድ ናሙና', 's', 'h', '#17407a', '#050a14', false, 0),
  (14, 'የከዋክብት ጉዞ', 'አክሽን', 2026, 132, '13+', 'የጠፈር ተጓዦች ወደ ሩቅ ፕላኔት የመጨረሻ ተልዕኮ ይሄዳሉ።', 'ሆሊውድ ናሙና', 'm', 'h', '#3a1a7a', '#08040f', false, 0)
on conflict (id) do nothing;

insert into public.movie_videos (movie_id,video_url) values
  (1, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4'),
  (2, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4'),
  (3, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4'),
  (4, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4'),
  (5, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'),
  (6, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4'),
  (7, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4'),
  (8, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4'),
  (9, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4'),
  (10, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4'),
  (11, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4'),
  (12, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4'),
  (13, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4'),
  (14, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4')
on conflict (movie_id) do nothing;

-- ልዩ (ክፍያ የሚፈልግ) ለማድረግ ምሳሌ:  update public.movies set premium = true where id in (3, 12);
