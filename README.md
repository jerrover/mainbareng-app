# Mabar (MainBareng) - Mobile Cross-Platform Application (IF670)

Aplikasi pencarian rekan main dan reservasi slot aktivitas olahraga (Sports) dan game kompetitif (Esports) berbasis cross-platform, dirancang untuk memenuhi capaian mata kuliah **IF670 Mobile Cross-Platform Programming**.

---

## 👥 Kelompok 2 (Team Mabar)
- **Jeremy Marvel** – 00000088987 (Backend & Database Architecture)
- **Yua Pedroza** – 00000089118 (UI/UX & User Research)
- **Jerikho Ruben** – 00000091162 (Product Scope & Requirements)
- **Hyun Jung** – 00000088991 (Algorithms, Credit Score & Skill Rating)
- **Ben Arief Moggalana** – 00000081977 (Mobile Client & CI/CD Pipeline)

---

## 🛠️ Tech Stack Baseline
- **Language:** TypeScript 100% (Strict mode across mobile & backend)
- **Mobile Client:** React Native 0.88 (Expo SDK 58) + TypeScript (`.tsx`)
- **Backend / API Service:** Node.js / Hono (TypeScript `.ts` + `tsx` runtime)
- **Database & Auth:** Supabase PostgreSQL with Row Level Security (RLS) & Atomic Locking Function
- **Reputation Engine:** Dual-axis reputation system (Credit Score & Activity Skill Rating)

---

## 📋 Core Modules (Locked FR Baseline W3)
- **Auth & Profile:** FR-01, FR-02
- **Session Management:** FR-03, FR-05 (Atomic Lock), FR-06
- **Discovery & Matching:** FR-04 (Play Now & Scheduled), FR-07 (Balanced Team Splitter)
- **Reputation & Review:** FR-08, FR-09, FR-10 (Credit Score), FR-11 (Skill Rating)
- **Utilities & Safety:** FR-12 (Split-Bill Estimator), FR-13 (Venue Catalog), FR-14 (Moderation), FR-15 (Notifications)

## Menjalankan proyek

Siapkan `.env` backend dan mobile dari masing-masing `.env.example`, lalu ikuti [urutan migrasi dan setup lokal](DEPLOYMENT.md#4-setup-basis-data--eksekusi-migrasi-supabase).

- Backend, dari `backend/`: `npm ci`, lalu `npm run dev`.
- Mobile, dari `mobile/`: `npm ci`, lalu `npx expo start`. Tambahkan `--web` untuk browser.
- Verifikasi: `npm run typecheck` di kedua direktori dan `npm test` di `backend/`.
