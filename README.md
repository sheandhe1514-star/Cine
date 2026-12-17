# ሲኒማ ቤቴ — ሙሉ ፓኬጅ (መተግበሪያ + ዳታቤዝ + ክፍያ ሰርቨር + APK)

```
www/                 ← አፑ (index.html + PWA ፋይሎች)
supabase/schema.sql  ← ዳታቤዝ (አንድ ጊዜ ብቻ Run ያድርጉ)
server/              ← የክፍያ ሰርቨር (Node.js) — ሚስጥራዊ ቁልፎች እዚህ ብቻ
.github/workflows/   ← Android APK በGitHub ደመና ላይ መገንቢያ
capacitor.config.json, package.json ← Android (Capacitor)
```

## ደረጃ 2 — Supabase (መግቢያ + የፊልም ዝርዝር)
1. https://supabase.com → **New project** (ነጻ)።
2. **SQL Editor → New query** → `supabase/schema.sql` ይዘቱን ለጥፈው **Run**።
3. **Authentication → Providers**: *Email* ክፍት ነው። (በስልክ ቁጥር ለመመዝገብ *Phone* + SMS አቅራቢ ያስፈልጋል — እስከዚያ በኢሜይል ይመዝገቡ።)
   ሙከራ ላይ ሳሉ **Authentication → Sign In / Providers → Email → "Confirm email"** ማጥፋት ይችላሉ።
4. **Project Settings → API**: `Project URL` እና **`anon public`** key ይቅዱ።
5. `www/index.html` ላይኛው ክፍል (`CB.supabaseUrl`, `CB.supabaseKey`) ይሙሉ።
   ⚠️ `service_role` key እዚህ **በፍጹም** አይግባ።
6. የራስዎን ፊልሞች: **Table Editor → movies** (ፖስተር = `poster_url`) እና **movie_videos** (ቪዲዮ = MP4 ወይም `.m3u8`)።
   ልዩ (የሚከፈልበት) ፊልም: `premium = true`።

## ደረጃ 3 — ቪዲዮ (Bunny.net) + ክፍያ (Chapa)
**ቪዲዮ:** Bunny.net → Stream → Library ይፍጠሩ → ቪዲዮ ይጫኑ → የ *HLS Playlist URL* (`…/playlist.m3u8`) ወደ `movie_videos.video_url` ይለጥፉ። ተጨማሪ ኮድ አያስፈልግም (hls.js አለ)።

**ክፍያ ሰርቨር** (በኮምፒውተርዎ ላይ ለመሞከር):
```
cd server
cp .env.example .env     # ይሙሉ: SUPABASE_URL, SUPABASE_SERVICE_KEY, CHAPA_SECRET_KEY, PUBLIC_URL, ALLOWED_ORIGINS
npm install
npm start
```
ከዚያ Render / Railway / Fly.io (HTTPS ያለው ሆስት) ላይ ይጫኑ፤ `.env` ዋጋዎችን እዚያ በ "Environment variables" ያስገቡ።
- Chapa ዳሽቦርድ → Settings → **Webhook URL** = `https://<የሰርቨርዎ-አድራሻ>/api/chapa/webhook`
- ዋጋዎችን ለመቀየር `server/plans.json` ያስተካክሉ (99 / 199 ETB ናሙና ነው)።
- መጀመሪያ **TEST** ቁልፍ (`CHASECK_TEST-…`) ይጠቀሙ፤ ሁሉ ሲሰራ ወደ LIVE ይቀይሩ።
- በአፑ ውስጥ `CB.apiBase = "https://<የሰርቨርዎ-አድራሻ>"` ይሙሉ።
- Telebirr: Chapa የቴሌብር/CBE Birr ክፍያን በራሱ checkout ገጽ ያቀርባል፤ የተለየ ኮድ አያስፈልግም።

## Android APK
**መንገድ ሀ — Android Studio ሳይጭኑ (GitHub):**
1. ይህን ፎልደር GitHub repo ላይ ይጫኑ (`.env` ፋይል እንዳይካተት — `.gitignore` ተዘጋጅቷል)።
2. **Actions → Build Android APK → Run workflow** → ሲጨርስ `cinema-bete-debug-apk` ያውርዱ → ስልክ ላይ ይጫኑ።

**መንገድ ለ — በኮምፒውተር:** Node.js + Android Studio ጭነው
```
npm install
npx cap add android
npx cap sync android
npx cap open android     # Build → Build APK(s)
```
- `appId` (`com.cinemabete.app`) Play Store ላይ ከመጫንዎ በፊት ይቀይሩ — ከታተመ በኋላ አይቀየርም።
- Play Store ለመልቀቅ ከሁለቱም መንገድ *release* ፊርማ (keystore) ያስፈልጋል።

## PWA (ያለ Play Store)
`www` ፎልደርን HTTPS ሆስት (Netlify / Cloudflare Pages) ላይ ይጫኑ → Chrome → ⋮ → **Install app**።

## ያልተሞከረ / ገና የቀረ
- እውነተኛ Supabase/Chapa አካውንት ላይ ገና አልተሞከረም (በሙከራ አስመስሎች ብቻ ተፈትኗል) — መጀመሪያ TEST ቁልፍ ይጠቀሙ።
- APK ግንባታ (GitHub Actions) ገና አልተሞከረም።
- DRM (Widevine) እና እውነተኛ ከመስመር ውጭ ውርድ ገና የለም።
- የዕይታ ታሪክ/ዝርዝር ከመሳሪያ ጋር ብቻ ነው የሚቀመጠው (ከአካውንት ጋር አልተመሳሰለም)።
