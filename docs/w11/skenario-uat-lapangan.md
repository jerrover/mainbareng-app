# Skenario Uji Coba Lapangan (UAT) & Protokol SUS — 10 Pemain Mabar

Dokumen ini merupakan panduan skenario pengujian lapangan (*User Acceptance Testing / UAT*) pemenuhan **Definition of Done 6 (DoD 6)** dan deliverable **B11.5** Milestone 3 (Week 11), mata kuliah IF670 Mobile Cross-Platform Programming, Universitas Multimedia Nusantara.

---

## 1. Tujuan Pengujian & Kriteria Keberhasilan (DoD 6)

Pengujian lapangan bertujuan untuk memvalidasi interaksi pengguna pada kondisi riil dengan melibatkan **10 mahasiswa aktif Universitas Multimedia Nusantara** sebagai partisipan uji mabar.

### Target Kriteria Keberhasilan:
* **Tingkat Keberhasilan Skenario (Success Rate):** $\ge 90\%$ tanpa intervensi teknis pengembang.
* **Overbooking Protection:** 0 kasus *slot collision* atau *overbooking* saat kuota 10 pemain terisi.
* **Balanced Split Accuracy:** Selisih rata-rata skill rating antara Tim A dan Tim B $\le 10\%$.
* **Skor Usabilitas (System Usability Scale / SUS):** Rata-rata skor $\ge 75$ (Kategori *Good / Acceptable*).

---

## 2. Profil & Roster 10 Partisipan Uji Coba

| No | Nama / Alias | NIM | Program Studi | Peran / Posisi Olahraga | Status Kehadiran |
| :-: | :--- | :-: | :--- | :--- | :-: |
| 1 | Partisipan 01 (Host) | 00000088987 | Informatika | Pivot / Striker | Terverifikasi |
| 2 | Partisipan 02 | 00000081977 | Informatika | Flank Kanan | Terverifikasi |
| 3 | Partisipan 03 | 00000088991 | Informatika | Anchor / Bek | Terverifikasi |
| 4 | Partisipan 04 | 00000089118 | DKV | Flank Kiri | Terverifikasi |
| 5 | Partisipan 05 | 00000091162 | Sistem Informasi | Kiper Utama | Terverifikasi |
| 6 | Partisipan 06 | 00000087123 | Informatika | Anchor | Terverifikasi |
| 7 | Partisipan 07 | 00000085432 | Teknik Komputer | Pivot | Terverifikasi |
| 8 | Partisipan 08 | 00000086789 | Informatika | Kiper Cadangan | Terverifikasi |
| 9 | Partisipan 09 | 00000089456 | Sistem Informasi | Flank | Terverifikasi |
| 10 | Partisipan 10 | 00000084321 | Manajemen | Universal All-round | Terverifikasi |

---

## 3. Skenario Pengujian Bertahap (Step-by-Step Task Scenario)

### Skenario 1: Onboarding, Autentikasi & Verifikasi Kredit
* **Instruksi:** Partisipan mengunduh berkas standalone APK `mabar-preview-v1.0.0.apk`, melakukan instalasi di HP Android masing-masing, membuka aplikasi, dan login menggunakan akun yang telah disediakan.
* **Ekspektasi:** Aplikasi langsung menampilkan nama profil, avatar inisial, dan badge skor kredit (Karma Score $\ge 80$).

### Skenario 2: Eksplorasi Feed & Pemilihan Sesi
* **Instruksi:** Partisipan menelusuri layar `Explore`, memfilter kategori olahraga "Futsal", dan memilih sesi target mabar *"Futsal Santai Malam Serpong 5v5"*.
* **Ekspektasi:** Data sesi live termuat dalam waktu $< 1.5$ detik dengan informasi venue, jam kick-off, kuota slot tersisa, dan biaya patungan per orang yang transparan.

### Skenario 3: Rebutan Slot Terakhir & Proteksi Atomic Locking (NFR-01)
* **Instruksi:** Partisipan ke-9 dan ke-10 secara serentak (paralel) menekan tombol *"Kunci 1 Slot Sekarang!"* pada layar Lobby.
* **Ekspektasi:** Database menjalankan stored procedure `join_session_atomic`. Kuota terisi tepat 10/10 pemain tanpa duplikasi slot. Jika ada partisipan ke-11 yang mencoba bergabung, aplikasi menampilkan Custom Alert Modal *"Lobi Penuh"*.

### Skenario 4: Pembagian Tim Berimbang Otomatis (FR-07)
* **Instruksi:** Host sesi menekan tombol *"Bagi Tim Sekarang"* di bagian atas daftar pemain lobi.
* **Ekspektasi:** Algoritma Greedy Balanced Team Splitter mengeksekusi request `POST /api/sessions/:id/teams/split`. Roster terbagi menjadi Tim Biru (5 pemain) dan Tim Merah (5 pemain) dengan komparasi Average Skill Rating seimbang.

### Skenario 5: Pengunggahan Bukti Patungan (FR-12)
* **Instruksi:** Partisipan mengunggah tangkapan layar bukti transfer m-banking (MyBCA / BCA Mobile / Livin) untuk pelunasan biaya lapangan.
* **Ekspektasi:** Engine Automated Receipt Gatekeeper memverifikasi bukti dalam waktu $< 2.5$ detik dan memberikan status lolos validasi (Confidence $\ge 90\%$).

---

## 4. Instrumen Kuesioner System Usability Scale (SUS)

Setelah seluruh skenario pengujian selesai, setiap partisipan mengisi 10 butir pertanyaan standar SUS dengan skala Likert 1 (Sangat Tidak Setuju) sampai 5 (Sangat Setuju):

1. Saya merasa akan sering menggunakan aplikasi Mabar ini saat ingin berolahraga bersama.
2. Saya merasa antarmuka aplikasi ini terlalu rumit untuk digunakan.
3. Saya merasa aplikasi ini mudah digunakan sejak pertama kali membuka.
4. Saya merasa membutuhkan bantuan teknis dari orang lain untuk dapat menggunakan fitur aplikasi ini.
5. Saya merasa berbagai fitur dalam aplikasi ini terintegrasi dengan sangat baik.
6. Saya merasa ada terlalu banyak hal yang tidak konsisten pada tata letak aplikasi ini.
7. Saya merasa kebanyakan orang akan dapat mempelajari aplikasi ini dengan sangat cepat.
8. Saya merasa aplikasi ini membingungkan dan tidak praktis saat membagi tim mabar.
9. Saya merasa sangat percaya diri saat menggunakan fitur-fitur pada aplikasi ini.
10. Saya merasa harus mempelajari banyak hal terlebih dahulu sebelum dapat menggunakan aplikasi ini dengan lancar.

---

## 5. Rumus Perhitungan Skor SUS

Untuk responden ke-$i$:
$$\text{Skor Ganjil} = \sum_{k \in \{1,3,5,7,9\}} (R_k - 1)$$
$$\text{Skor Genap} = \sum_{k \in \{2,4,6,8,10\}} (5 - R_k)$$
$$\text{SUS Score}_i = (\text{Skor Ganjil} + \text{Skor Genap}) \times 2.5$$

Target rata-rata skor SUS gabungan seluruh 10 partisipan adalah **$> 75$** (*Grade B / Excellent*).

---

*Dokumen ini merupakan bagian dari Berita Acara UAT Milestone 3 IF670 Kelompok 2.*
