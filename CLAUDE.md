# Frontend — Next.js PWA

Next.js 16 (App Router) / React 19 / TypeScript / Tailwind v4 / shadcn-ui. Dirancang untuk **tablet di dapur dengan koneksi tidak stabil** — offline-first bukan fitur tambahan, tapi asumsi dasar.

Baca dulu [../CLAUDE.md](../CLAUDE.md) untuk konteks domain.

Asal-usul: project ini di-generate dari v0.app (lihat `README.md`), lalu dikeraskan secara bertahap. Nama package masih `my-v0-project`.

---

## Struktur

```
app/            # App Router — hanya routing + layout, isinya tipis
  admin/        # master data (outlets, users, plate colors, menus, waste reasons)
  kitchen/      # conveyor, produce, expired, dashboard  (layar tablet)
  production/   # planning, waste
  operation/    # sales-input, closing-report
  report/       # daily-summary, waste-analysis, close-day-logs, closing-reports, production-item-list
  login/        # /login, /login/admin (email+password), /login/kitchen (PIN)
  offline/      # fallback dokumen untuk service worker
components/     # SEMUA layar sebenarnya ada di sini, flat, satu file per layar
  ui/           # primitif shadcn
hooks/          # wrapper SWR per domain (use-production, use-menus, ...)
lib/
  api/          # batas API: client.ts (axios) + base-service.ts + services/*
  config.ts     # base URL + helper token
  types.ts      # tipe domain lintas-fitur
services/       # layanan browser lintas-fitur: offline-queue, api-errors, error-logger
stores/         # Zustand: auth, connectivity, outlet aktif, UI operasional
tests/          # Vitest + Testing Library
docs/           # keputusan arsitektur (sudah ada sebelumnya, tetap berlaku)
modules/        # kosong, dicadangkan untuk modularisasi masa depan
```

Halaman di `app/` sengaja tipis — biasanya hanya `<AuthGuard>` membungkus satu komponen dari `components/`. Cari implementasinya di `components/`, bukan di `app/`.

`docs/` yang sudah ada tetap jadi rujukan: [architecture-decisions.md](docs/architecture-decisions.md), [offline-strategy.md](docs/offline-strategy.md), [pwa-strategy.md](docs/pwa-strategy.md), [future-realtime.md](docs/future-realtime.md).

---

## Rantai Data (jangan dipotong)

```
Komponen  →  hooks/use-*.ts (SWR)  →  lib/api/services/*.ts  →  lib/api/client.ts (axios)
```

Jangan pernah memanggil `apiClient` langsung dari komponen. Hook memegang cache key + revalidasi; service memegang bentuk request/response dan transformasi.

Contoh transformasi yang hidup di service: `productionService.savePlan()` memuat master plate color sekali, lalu mengubah baris plan berbentuk `{ timeSlot, white: 5, blue: 3 }` menjadi `{ timeSlot, items: [{ plateColorId, qty }] }` yang diminta backend. Warna yang tidak ada di master → melempar error.

**Cache `colorMap` dikunci per outlet.** Sejak plate color jadi milik brand, dua brand boleh sama-sama punya "White" dengan id dan harga berbeda; satu peta global akan menyimpan salah satunya lalu memakainya untuk outlet mana pun — tanpa error, hanya target plan yang menempel ke piring brand lain. Peta itu dibuang oleh `productionService.invalidatePlateColors()`, yang dipanggil `usePlateColors()` setiap kali master berubah.

### Penanda waktu: satu perhitungan, bukan dua

`lib/time-slot.ts` memetakan waktu → slot → penanda, dan **hanya berkas itu** yang boleh melakukannya. Sebelumnya layar planning memilih warna dari nomor urut baris sementara conveyor dan expired menghitungnya dari jam `produced_at` — dua algoritma yang harus selalu sepakat, disalin di tiga berkas, tanpa apa pun yang menjaganya. Kalau butuh penanda di layar baru, panggil `markerAt()`; jangan hitung sendiri.

`contrastTextColor()` menghitung warna teks dari kecerahan latar (luminansi WCAG, bukan rata-rata RGB). Warna teks sengaja **tidak** disimpan di basis data: dua nilai untuk hal yang sama akan menyimpang, dan yang muncul adalah badge kuning bertulisan putih.

`useTimeSlots(outletId)` untuk layar dapur, `useTimeSlotsByBrand(brandId)` untuk halaman setelan admin. Keduanya gagal-tertutup saat penyaringnya kosong.

### Brand ikut ke cache key
Satu outlet melayani satu brand, dan menu serta plate color menempel ke brand. Karena itu `useMenus(outletId)` dan `usePlateColors(outletId)` memasukkan `outletId` ke SWR key. Key statis adalah bug diam: berpindah outlet akan menampilkan data brand sebelumnya dari cache. Layar admin sengaja memanggilnya **tanpa** `outletId` — master menampilkan semua brand. Lihat [../docs/brand-feature-plan.md](../docs/brand-feature-plan.md).

### Konfigurasi SWR global (`components/providers.tsx`)
```
revalidateOnFocus: false        # tablet dapur sering berpindah fokus
revalidateOnReconnect: true
shouldRetryOnError: isTransientApiError
errorRetryCount: 2
errorRetryInterval: 5000
```
Data conveyor & stats di-poll `refreshInterval: 30000`. Belum ada realtime — rencananya di [docs/future-realtime.md](docs/future-realtime.md).

---

## Offline & Antrean Mutasi

Ini bagian paling halus di frontend. Baca `services/offline-queue.ts` sebelum menyentuh apa pun di jalur mutasi.

**Alur:**
1. Request interceptor menempelkan `Authorization` + `X-Client-Request-Id` (UUID unik per aksi user) ke setiap POST/PUT/PATCH.
2. Kalau request gagal dengan error transien (`isTransientApiError`: tanpa status, 408/425/429, ≥500, `ERR_NETWORK`, timeout), response interceptor memasukkannya ke IndexedDB (`maharasa-offline-queue`).
3. `ConnectivityMonitor` mendengarkan event `online`/`offline`, memperbarui `connectivity-store`, dan mengosongkan antrean saat koneksi kembali.
4. `drainOfflineQueue()` mengirim ulang urut waktu pembuatan. Sukses → dihapus. Error non-transien atau ≥8 percobaan → dibuang (dead-letter) dan drain lanjut. Error transien → berhenti, coba lagi nanti.

**Dua jenis ID, jangan tertukar:**
- `createRequestId()` — UUID acak, **unik per aksi user**. Ini yang jadi kunci idempotensi di server. Dua aksi identik yang sah (produksi item sama dua kali) harus punya id berbeda, kalau tidak backend akan memutar ulang respons pertama dan diam-diam membuang yang kedua.
- `createQueueRequestId()` — hash isi request. Hanya dipakai sebagai kunci dedup antrean ketika header belum ada.

**Antrean milik user, bukan milik tablet (DB versi 2).** Retry memakai token user yang *sedang* login, jadi tanpa pemilik aksi user A yang diantre offline tercatat atas nama user B begitu B login (userstamps), atau ditolak 403 lalu dibuang. Karena itu:
- Setiap item membawa `userId` (dari `auth-store` saat enqueue).
- `drainOfflineQueue()` hanya mengirim milik user yang login. Milik user lain **dilewati, tidak dibuang**, dan tidak menghentikan drain. Tanpa user login: tidak ada yang dikirim.
- Item dari DB versi 1 diberi `userId: "unknown"` oleh upgrade dan dikirim user mana pun yang login — keputusan transisi supaya antrean lama tidak hilang (pemiliknya tidak diketahui).
- `ConnectivityMonitor` men-drain saat user berganti, bukan hanya saat online/mount — ia tidak di-mount ulang saat login.
- Banner menampilkan "Ada N aksi tertunda milik user lain"; logout dengan antrean sendiri meminta konfirmasi (`hooks/use-guarded-logout.tsx`, dialog shadcn, bukan `window.confirm`).

Test yang membuka DB langsung harus memakai `OFFLINE_QUEUE_DB_VERSION`, bukan literal — membuka versi lebih rendah dari yang ada melempar `VersionError`.

**Yang tidak diantre:** endpoint auth (`/login`, `/login-pin`, `/logout`, `/auth/refresh`) dan payload `FormData` (upload foto waste).

Header `Authorization` sengaja tidak ikut disimpan (`normalizeHeaders` membuangnya) — token segar dipasang ulang oleh interceptor saat retry.

---

## State (Zustand)

| Store | Persist | Isi |
|-------|---------|-----|
| `auth-store` | `maharasa-auth-session` | `user`, `status`, `lastRestoredAt` |
| `outlet-store` | `maharasa-active-outlet` | `selectedOutletId` — lihat peringatan di bawah |
| `connectivity-store` | — | `isOnline`, `pendingMutationCount`, timestamp |
| `operational-ui-store` | — | status drain antrean |

Token JWT sendiri ada di `localStorage` (`auth_token`), dikelola `lib/config.ts`, terpisah dari store.

**`selectedOutletId` bertahan lintas pengguna — jangan pakai mentah.**

Tablet dapur dipakai bergantian, dan `outlet-store` persist di localStorage tanpa ikut dibersihkan `clearSession()`. Dua pagar menjaganya, keduanya perlu:

1. **`OutletProvider` menurunkan** `selectedOutletId` dari nilai tersimpan, dan hanya mempercayainya setelah terbukti ada di `outlets` yang boleh dilihat user ini. Selama daftar outlet belum datang, nilainya `""` — gagal-tertutup, tidak ada yang di-fetch. Jangan kembalikan pemakaian nilai store secara langsung: koreksinya lewat effect punya jendela antara halaman terbuka dan `/master/outlet` menjawab, dan selama jendela itu setiap hook sudah menembak dengan outlet pengguna sebelumnya.
2. **Login mereset pilihan ke `""`** (`use-auth.tsx`). Pagar pertama tidak menutup kasus dua pengguna yang sama-sama memegang outlet itu — tidak ada yang janggal untuk ditolak, dan orang berikutnya diam-diam bekerja di outlet yang salah. Resetnya di **login**, bukan logout: tab yang ditutup tanpa logout dan sesi yang diakhiri interceptor 401 tidak pernah melewati jalur logout.

Perlu diingat `outletScopedKey()` **tidak** menolong di sini — ia gagal-tertutup untuk outlet *kosong*, bukan outlet *basi*. Server pun tidak selalu menahan: `outlet.access` melewati admin sepenuhnya, dan dua user yang sama-sama memegang outlet itu tidak kena 403. Yang muncul bukan kebocoran melainkan salah atribusi — piring tercatat ke outlet yang keliru, tanpa ada yang menandai.

Dijaga [outlet-context.test.tsx](tests/lib/outlet-context.test.tsx) dan [use-auth-outlet-reset.test.tsx](tests/hooks/use-auth-outlet-reset.test.tsx).

**`user.id` selalu string.** Semua respons user dilewatkan `transformUser()` di [lib/api/services/auth.ts](lib/api/services/auth.ts) — `/login`, `/login-pin`, dan `/auth/me`. `users.id` satu-satunya auto-increment di backend, jadi dulu ia terkirim sebagai angka dan hanya jalur login yang menormalkannya; akibatnya id berubah bentuk di tengah sesi begitu `refreshUser()` jalan. `UserResource` sekarang sudah melakukan cast, tapi normalisasi di sini tetap dipertahankan — sebagai pagar untuk respons lama, meski `/auth/me` kini tidak lagi di-cache service worker.

**Pemulihan sesi (`hooks/use-auth.tsx`) — perilaku sengaja:**
- API 401/404 saat restore → sesi dibersihkan.
- API error transien (backend down / offline) → sesi **dipertahankan**, status tetap `authenticated`. Operator tidak boleh terlempar keluar hanya karena wifi dapur putus.
- `refreshUser()` hanya jalan sekali saat `AuthProvider` mount. Ia **bukan** yang menjaga sesi tetap hidup — itu tugas interceptor di bawah.

**Perpanjangan token (`lib/api/client.ts`) — jangan dipotong:**

Token JWT hidup 60 menit (`JWT_TTL`, default), sementara tablet dapur membuka PWA sepanjang shift. Interceptor 401 yang menanganinya:

1. 401 di endpoint non-auth → tukar token lewat `POST /auth/refresh`, lalu ulang request aslinya.
2. Retry memakai `apiClient(config)` supaya `X-Client-Request-Id` yang sudah menempel ikut terbawa. **Ini wajib** — id baru membuat server memperlakukan retry sebagai aksi kedua, bukan aksi yang sama.
3. Penukaran di-*single-flight* (`inFlightRefresh`). Satu layar menjalankan beberapa hook SWR sekaligus, dan tiap penukaran mem-blacklist token sebelumnya, jadi dua penukaran bersamaan saling membatalkan.
4. Request yang tiba membawa token lama padahal penyimpanan sudah berisi token baru → langsung diulang, tanpa menukar lagi.
5. Retry tetap 401, atau penukaran ditolak → `endSession()`: token dibuang **dan** store dibersihkan. Membuang token saja meninggalkan `status: "authenticated"`, jadi `AuthGuard` terus meloloskan halaman yang datanya tidak akan pernah datang.
6. 401 dari `/login`, `/login-pin`, `/logout`, `/auth/refresh` sendiri tidak memicu penukaran — di sana 401 berarti kredensial salah, bukan sesi basi.

Catatan penting: **401 bukan error transien** (`isTransientApiError`), jadi mutasi yang kena 401 tidak masuk antrean offline. Sebelum ada perpanjangan token, itu berarti piring yang dicatat setelah token mati hilang tanpa jejak. Kalau menyentuh jalur ini, jaga agar 401 selalu berujung di salah satu: berhasil di-retry, atau sesi diakhiri.

---

## Otorisasi Halaman

`components/auth-guard.tsx` melakukan tiga pemeriksaan: terautentikasi → `allowedRoles` (opsional) → akses modul.

**Tujuan redirect hidup di satu tempat: `landingRouteFor()` di [lib/constants/access.ts](lib/constants/access.ts).** Dipakai tiga pemanggil — layar login admin, pantulan `AuthGuard`, dan `app/page.tsx`. Jangan tulis peta tujuan kedua.

Dua jebakan yang sudah pernah menggigit:

1. **Prioritas, bukan urutan array.** Versi lama mengiterasi `module_app` milik user, jadi pemenangnya adalah modul yang kebetulan tercatat paling awal — dan urutan itu mengikuti urutan kotak dicentang di layar User Management. Dua user dengan izin identik mendarat di halaman berbeda. Urutannya sekarang di `MODULE_PRIORITY`.
2. **Setiap modul butuh halaman index.** `AuthGuard` dulu memantulkan ke `/${modul}`, dan tidak satu pun modul punya `page.tsx` — jadi setiap pantulan mendarat di 404. Sekarang tiap modul punya index yang meneruskan ke layar pertamanya.

`landingRouteFor()` mengembalikan `null` kalau user tidak punya modul berhalaman. Itu disengaja — pemanggil harus mengirimnya ke `/login`, bukan menebak. Cadangan lamanya `/admin/plate-colors`, halaman yang justru paling tidak boleh dibuka user tanpa modul.

Akses modul diambil dari `user.module_app`. Kalau prop `allowedModules` diberikan, itu yang berlaku; kalau tidak, segmen pertama pathname dipakai (`/kitchen/conveyor` → modul `kitchen`). Gagal → dialihkan ke modul pertama yang dimiliki user, atau `/login`.

`components/sidebar-nav.tsx` memfilter section navigasi dengan `module_app` yang sama. Kalau menambah halaman baru, daftarkan di kedua tempat.

Ini otorisasi sisi klien saja — kenyamanan, bukan keamanan. Penegakan sebenarnya harus ada di backend (dan saat ini banyak endpoint belum menegakkannya, lihat [../docs/known-issues.md](../docs/known-issues.md)).

---

## PWA

`next-pwa` dikonfigurasi di `next.config.mjs`, nonaktif di development.

Strategi cache:
- **CacheFirst** — `/_next/static/*`, font Google, gambar
- **NetworkFirst, timeout 3 detik** — GET `/api/*` (cache 5 menit) dan navigasi halaman (cache 24 jam)
- **Tidak di-cache:** `/auth/me`, `/users`, `/sales`, `/closing-reports`, `/reports/pos-data` — identitas user dan angka rekonsiliasi. Daftarnya di [lib/pwa-cache-policy.mjs](lib/pwa-cache-policy.mjs); fungsinya harus **mandiri** (tanpa import/variabel luar) karena workbox menyalin source-nya ke `sw.js`.
- Fallback dokumen: `/offline`

**Cache API dikunci URL, bukan token.** Di tablet bersama, user berikutnya bisa disajikan respons user sebelumnya begitu jaringan lewat timeout 3 detik. Karena itu `api-runtime-cache` dibuang (`clearApiCaches()` di [lib/pwa-cache.ts](lib/pwa-cache.ts)) di setiap batas sesi: **login** (ditunggu sebelum `setSession`, alasan sama dengan reset outlet) dan **`clearSession()`** di `auth-store` — yang dipanggil logout, interceptor 401, dan restore yang ditolak. Dijaga `use-auth-cache-clear.test.tsx`.

Dua setelan yang sudah disetel sengaja, jangan diubah tanpa alasan kuat:
- `reloadOnOnline: false` — di internet berkedip, event online/offline memicu full reload berulang. Pemulihan sudah ditangani `ConnectivityMonitor` + `revalidateOnReconnect`.
- `networkTimeoutSeconds: 3` (bukan 8) — 8 detik membuat UI dapur menggantung terlalu lama sebelum jatuh ke cache.

`public/sw.js`, `public/workbox-*.js`, `public/fallback-*.js` adalah artefak build. Jangan diedit manual.

---

## Package manager: npm

`package-lock.json` di-commit, dan build/CI memakai **`npm ci`** (bukan `npm install`) supaya versi dependensi sama di setiap mesin. Repo ini sempat punya `pnpm-lock.yaml` + field `packageManager: pnpm`, sementara `package-lock.json` di-gitignore — tidak ada lockfile yang benar-benar berlaku. Jangan tambahkan lockfile pnpm/yarn lagi; menambah dependensi berarti `npm install <paket>` lalu commit `package-lock.json`-nya.

## Testing

```bash
npm test
npm run test:watch
npx vitest run tests/services/offline-queue.test.ts
```

Vitest + jsdom + Testing Library, setup di `tests/setup.ts`, `fake-indexeddb` untuk menguji antrean offline. Alias `@/` dipetakan di `vitest.config.mts` mencerminkan `tsconfig.json`.

---

## Jebakan

- **Typecheck menggagalkan build** (`ignoreBuildErrors: false`). `npx tsc --noEmit` saat ini bersih — jaga tetap begitu, jangan hidupkan lagi flag itu untuk melewati error.
- **`lib/types.ts`:** union `PlateColor` sudah dibuang — plate color adalah master data ber-UUID (`PlateColorConfig`), dan daftar nama warna yang tersisa hanyalah palet badge milik `components/plate-color-badge.tsx`. Yang masih menyimpang: `ProductionItem` di `lib/types.ts` berbeda dari `ProductionItem` di `lib/api/services/production.ts` — yang dipakai kode aktif adalah yang di service.
- **State awal store harus sama di server dan client.** Jangan baca API browser (`navigator.onLine`, `localStorage`, ukuran layar) di initializer store atau saat render. Node 21+ punya `navigator` global tanpa `onLine`, jadi `connectivity-store` dulu ter-SSR sebagai offline. React 19 tidak membuang node `<body>` yang tidak dikenalnya saat hydration gagal, sehingga banner "Offline" dari HTML server tertinggal permanen sebagai DOM yatim. Isi nilai sebenarnya di effect (lihat `ConnectivityMonitor`).
- **Bentuk respons backend tidak seragam.** Sebagian endpoint mengembalikan `{ status, message, data }`, sebagian `{ success, data }`. Service frontend menyesuaikan satu per satu. Cek bentuk aktualnya saat menambah endpoint.
