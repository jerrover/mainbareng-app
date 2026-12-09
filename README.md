# Mabar (MainBareng) — Mobile Cross-Platform Application (IF670)

Aplikasi mobile cross-platform untuk pencarian rekan bermain, reservasi slot anti-overbooking, pembagian tim berimbang, dan koordinasi patungan pada cabang olahraga fisik (Sports) serta game kompetitif (Esports). Dikembangkan untuk memenuhi capaian mata kuliah **IF670 Mobile Cross-Platform Programming**, Universitas Multimedia Nusantara.

---

## Live Production & Release Links

| Komponen | URL / Lokasi | Keterangan |
|---|---|---|
| **Web Landing Page** | https://mabarapp.vercel.app/ | Halaman publik distribusi aplikasi & QR Code APK |
| **Standalone Android APK** | https://github.com/jerrover/mainbareng-app/releases/latest/download/mabar.apk | Build produksi mandiri (`com.mabar.app`, ~70.4 MB, OTA aktif) |
| **Production Backend API** | https://mainbareng-app.vercel.app/health | Hono REST API di Vercel Serverless (`HTTP 200 OK`) |
| **Deployment Guide** | [DEPLOYMENT.md](DEPLOYMENT.md) | Panduan setup lokal, migrasi SQL, Vercel, dan EAS Build |
| **API Contract** | [backend/API_REFERENCE.md](backend/API_REFERENCE.md) | Spesifikasi endpoint, autentikasi Bearer JWT, dan payload |

### Demo Credentials (Evaluasi Produksi)

| Peran | Email | Password | Status |
|---|---|---|---|
| **Host Demo** | `demo.host@mabar.app` | `mabar123` | Email terverifikasi, Credit Score 100 |
| **Player Demo** | `demo.player@mabar.app` | `mabar123` | Email terverifikasi, Credit Score 100 |

---

## Kelompok 2 (Team Mabar)

| Nama | NIM | Peran Utama |
|---|---|---|
| **Jeremy Marvel** | `00000088987` | Project Manager & Full-Stack Lead |
| **Jerikho Ruben** | `00000091162` | Core Full-Stack & Mobile Engineer |
| **Yua Pedroza** | `00000089118` | UI/UX Designer & Frontend |
| **Ben Arief Moggalana** | `00000081977` | Mobile Frontend & QA Integration |
| **Hyun Jung** | `00000088991` | Backend Verification & Load Testing |

---

## Tech Stack & Architecture

- **Language:** TypeScript 100% (strict mode di `backend/` dan `mobile/`)
- **Mobile Client (`mobile/`):** React Native 0.88, Expo SDK 58 (`com.mabar.app`), React Navigation 7, Zustand 5, TanStack Query 5, `expo-updates` OTA
- **Backend API (`backend/`):** Hono v4 di atas Node.js 22 LTS (Vercel Serverless Functions), Zod v4 validation, Sharp (WebP), Tesseract.js fallback
- **Database & Realtime:** Supabase Managed PostgreSQL 15+ (Singapore) dengan 13 tabel relasional, Row-Level Security (RLS), 4 Atomic RPC (`join_session_atomic` dengan `FOR UPDATE`, `leave_session_atomic`, `submit_peer_reviews_atomic`, `create_session_with_host`), Storage (`avatars`, `receipts`), dan Realtime CDC WebSockets
- **Security:** `LargeSecureStore` (AES-256 CTR + hardware-backed `expo-secure-store`), Bearer JWT Auth Middleware, `usesCleartextTraffic: false`, R8/ProGuard minify, `babel-plugin-transform-remove-console`

---

## Fitur Utama (Rilis Final Week 14)

- **Autentikasi & Profil Pemain:** Registrasi dan login Email & Password, jembatan web reset password, pengaturan identitas game (IGN, ID, role), serta profil statistik dengan **Radar Chart OVR 5-Sumbu** (`Teamwork`, `Fair Play`, `Reliability`, `Experience`, `Skill Fit`).
- **Discovery & Katalog Venue:** Pencarian sesi mode *Play Now* maupun *Scheduled*, filter cabang olahraga dan esports, sortir jarak terdekat berbasis GPS (`expo-location`), serta katalog **55 venue Tangerang & Tangerang Selatan** dengan tautan Maps dan WhatsApp pengelola.
- **Atomic Booking & Balanced Team Splitter:** Penguncian kuota otomatis (`LOCKED`) bebas overbooking melalui `join_session_atomic`, pembatalan slot secara aman sebelum lock-in, serta pembagian 2 tim berimbang (`80% Skill Rating + 20% Credit Score`) dengan dukungan *Duo Lock*.
- **Real-Time Session Chat & Hybrid OCR Split-Bill:** Ruang obrolan per sesi berbasis Supabase Realtime dengan masa tenggang 7 hari pasca-sesi, kalkulator patungan otomatis, serta **Hybrid Receipt Gatekeeper** (On-Device ML Kit OCR dengan fallback serverless Hono dan konversi WebP).
- **Peer Review, Credit Score & Safety:** Evaluasi 3 dimensi pasca-sesi, pembaruan Credit Score dinamis (`0–100`, Host Lock `<80`, Suspend `<=50`, passive recovery `+2/hari`), fitur pelaporan dan pemblokiran pengguna, serta pengingat jadwal lokal H-24 dan H-2 (`expo-notifications`).

---

## Struktur Direktori

```text
.
├── .github/workflows/   # CI (ci.yml), deploy backend Vercel, EAS APK build, & OTA auto-update
├── backend/             # Hono REST API, domain services, migrasi SQL 001–011, & tests
├── mobile/              # Aplikasi Expo React Native (Langui Fusion dark theme)
├── web/                 # Landing page statis & QR download (mabarapp.vercel.app)
└── docs/                # ADR keputusan teknis, bukti RLS/CI, & skenario UAT
```

---

## Menjalankan Proyek & Verifikasi

1. **Konfigurasi Environment:** Salin `backend/.env.example` ke `backend/.env` dan `mobile/.env.example` ke `mobile/.env`, lalu ikuti langkah migrasi SQL (`001`–`011`) dan seeding (`npm run seed`) di [DEPLOYMENT.md](DEPLOYMENT.md).
2. **Backend (`backend/`):**
   ```bash
   npm ci
   npm run dev        # Server lokal di http://localhost:3001
   ```
3. **Mobile (`mobile/`):**
   ```bash
   npm ci
   npx expo start     # Tekan 'a' untuk Android atau 'w' untuk Web
   ```
4. **Verifikasi Kualitas:**
   - Static Typecheck: `npm run typecheck` di `backend/` dan `mobile/` (`0 error`)
   - Unit & Integration Tests (`backend/`): `npm test -- --coverage` (`148 passed`, `72.07%` line coverage)
   - Real-Backend E2E (`backend/`): `npm run test:e2e` (Playwright Host & Player paralel)
   - Concurrency Load Test: `backend/tests/concurrency/join-slot-race.k6.js` (Grafana k6 hingga 50 VU, `0 overbooking`, p95 `784.8 ms`)
