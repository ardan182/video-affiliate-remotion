# Progres Implementasi — Affiliate Video Studio

Dokumen ini mencatat status nyata pengerjaan. Diperbarui setiap milestone.

Terakhir diperbarui: 15 Desember 2026

## Status ringkas

| Milestone | Status |
|---|---|
| M0 — Fondasi & technical spike | Selesai |
| M1 — Proyek & video | Selesai |
| M2 — Naskah & pengaturan | Selesai |
| M3 — Voiceover (TTS) | Selesai |
| M4 — Whisper & caption | Selesai |
| M5 — Editor & preset | Selesai |
| M6 — Render & ekspor | Selesai |
| M7 — Stabilisasi | Selesai |
| M8 — Efek & transisi Remotion | Selesai |
| M9 — Timeline multi-klip, transisi & efek per klip | Selesai |

## M0 — Fondasi & technical spike

- [x] Git init + .gitignore
- [x] Scaffold React + TypeScript + Vite di `frontend/`
- [x] Install Remotion 4.0.549, Player, CLI
- [x] Virtualenv Python 3.12 + FastAPI, faster-whisper, google-genai, edge-tts, keyring
- [x] Kontrak tipe props composition
- [x] Composition Remotion minimal + Player
- [x] Render 720p uji berhasil
- [x] FastAPI health + deteksi runtime (node, ffmpeg, whisper)
- [x] Uji faster-whisper pada audio ucapan nyata
- [x] Catat versi runtime & hasil spike

### Hasil spike M0

- Node v24.24.0, npm 11.21.3, Python 3.12.10, FFmpeg/FFprobe 9.1.
- Remotion 4.0.549 + Chrome Headless Shell 158.0.8127.2 terunduh otomatis.
- Render `AffiliateVideo` 720×1280, 30 fps, 6 detik: **±17,3 detik** setelah bundel pertama (bundel awal ±24,5 detik).
- Output tervalidasi FFprobe: H.264 + AAC, 6,016 detik.
- faster-whisper `tiny` int8 CPU pada audio Indonesia 8,7 detik: 0,93 detik transkripsi, word timestamps keluar.
- **Kompatibilitas penting:** av 19 mematahkan faster-whisper 1.2.1 (`metadata_errors`). Pin **av==16.1.0**.
- Belum diukur: 1080p, model Small, render 3 menit. Akan diukur di M6/M7.

## M1 — Proyek & video

- [x] Skema SQLite: proyek, settings, jobs, presets, renders
- [x] Struktur folder proyek + `project.json` dengan penulisan atomik
- [x] API daftar, buat, ubah nama, pindah folder, hapus, dan buka folder proyek
- [x] Upload MP4: validasi FFprobe, batas 3 menit, poster, arsip video lama
- [x] Streaming media lokal dengan dukungan HTTP Range
- [x] Shell aplikasi: topbar, breadcrumb, status layanan, beranda proyek
- [x] Halaman proyek dengan stepper 1 Video → 2 Naskah → 3 VO & Caption → 4 Editor
- [x] Upload drag-and-drop + progress nyata, metadata sumber, ganti video
- [x] Kelola proyek: ubah nama, pindah folder induk, hapus dengan konfirmasi
- [x] Pengaturan: folder proyek, model Whisper, bahasa caption, penyedia TTS
- [x] Status runtime (Node, FFmpeg, Remotion, Python, Whisper, Chromium)
- [x] Uji API dan uji browser end-to-end

### Hasil uji M1

- `pytest`: **13 tes lolos** (proyek, upload, Range media, settings, keamanan path, hapus).
- Uji browser headless: buat proyek → upload video 6 detik → cek metadata → ubah nama → simpan pengaturan → hapus proyek. **Lolos.**
- Video uji tervalidasi: MP4 H.264/AAC, 720×1280, 30 fps, 6 detik; poster JPG dibuat.
- Video pengganti diarsipkan ke `input/archive/`, sumber aktif tetap `input/source.mp4`.
- Catatan lingkungan: port 5173 di mesin ini dipakai aplikasi lokal lain; uji memakai frontend port **5180** dan proxy `/api` tetap bekerja.

## M2 — Naskah & pengaturan

- [x] Tahap 2 Naskah aktif di halaman proyek (sebelumnya placeholder)
- [x] Data produk: nama, deskripsi, manfaat, target pembeli, harga/promo opsional
- [x] Editor naskah tulis/tempel dengan autosave (debounce 700 ms, antrean simpan berurutan)
- [x] Indikator simpan nyata: tersimpan / belum tersimpan / menyimpan / gagal + coba lagi
- [x] Estimasi durasi dari jumlah kata + peringatan bila >3 menit atau jauh dari target/video
- [x] Target durasi preset 30 dtk / 1 mnt / 2 mnt + custom 5–180 detik
- [x] Bahasa naskah Indonesia/English; jumlah variasi draft 1/3/5 tersimpan untuk tahap VO
- [x] Kartu varian naskah dapat diedit satu per satu dan dipilih sebagai naskah aktif
- [x] API `PUT /api/projects/{id}/script` dengan validasi (target, bahasa, varian, batas karakter)
- [x] Salinan `script/selected-script.txt` + `script/drafts.json` di folder proyek
- [x] Mengubah teks/bahasa naskah membatalkan VO & caption lama (tidak lagi cocok)
- [x] Tab "Buat draft Google" tampil nonaktif jujur — aktif di M3 bersama TTS & API key

### Hasil uji M2

- `pytest`: **18 tes lolos** (13 M1 + 5 naskah: simpan produk+naskah, validasi, invalidasi VO, varian, kompatibilitas manifest lama).
- Uji browser headless: buat proyek → isi produk + naskah → autosave → target custom 45 dtk → reload. **Lolos**, nilai terbaca kembali persis.
- E2E M1 dijalankan ulang: **tetap lolos** (tidak ada regresi).
- Lint Oxlint bersih; `npm run build` berhasil.
- Catatan: backend `--reload` lama tidak selalu memuat route baru; restart backend setelah perubahan API besar.

## M3 — Voiceover (TTS)

- [x] Tahap 3 VO aktif: ringkasan naskah, penyedia, bahasa, gaya, pilihan suara
- [x] Penyimpanan API key lokal (keyring Windows, fallback file privat) — tidak pernah ke frontend/log/project.json
- [x] Pengaturan: isi/ganti/hapus key Gemini & Google Cloud, uji koneksi, status hanya ••••4 digit terakhir
- [x] Model Gemini Flash/Pro dapat dipilih (default `gemini-2.5-flash-preview-tts`)
- [x] Katalog suara: 25 suara Gemini, Google Cloud (live dari API bila key ada, curated bila tidak), Edge (live)
- [x] Sistem job persisten: satu job berat aktif (409 bila bentrok), polling status nyata, batal, coba lagi, pemulihan setelah restart
- [x] Pembuatan VO per provider; naskah panjang dipecah per kalimat dan digabung kembali
- [x] Contoh suara per kartu (job preview, ter-cache per kombinasi di folder proyek)
- [x] Import audio MP3/WAV/M4A/OGG/OPUS/FLAC dengan validasi & progress upload
- [x] Semua VO dinormalisasi ke `audio/voiceover.wav` mono 48 kHz; metadata provider/suara/gaya/durasi/hash naskah di manifest
- [x] VO >3 menit ditolak; VO baru menggugurkan caption lama; mengubah naskah menggugurkan VO (M2)

### Hasil uji M3

- `pytest`: **28 tes lolos** (18 lama + 10 baru: kebocoran kunci, chunking, parsing audio L16 Gemini, katalog suara, VO Edge sungguhan, konflik satu job 409, import audio).
- Uji browser: isi key Gemini palsu → tersimpan sebagai status ••••9999 → hapus lagi; proyek → naskah → contoh suara Edge → buat VO → pemutar muncul. **Lolos.** Kunci palsu dibersihkan dari keyring setelah uji.
- E2E M1 + M2 dijalankan ulang: **tetap lolos**.
- Lint Oxlint bersih; `npm run build` berhasil.
- Belum teruji dengan key asli: panggilan Gemini TTS & Google Cloud TTS sungguhan (butuh key pengguna di Pengaturan). Jalur Edge & import terbukti jalan; Gemini memakai SDK resmi + penanganan audio L16 yang diuji satuan.

## M4 — Whisper & caption

- [x] Job transkripsi lokal faster-whisper (int8 CPU, model dari Pengaturan, default Small)
- [x] Word timestamps → kata kanonis; cue dikelompokkan backend (maks 6 kata / 3,5 dtk / 42 karakter, pecah di akhir kalimat & jeda)
- [x] Bahasa caption: Indonesia / Inggris / Otomatis; nama produk dipakai sebagai petunjuk konteks transkripsi
- [x] Panel progres job nyata: tahap memuat model (info unduhan pertama ±466 MB Small), jumlah kata terdeteksi, batal & coba lagi
- [x] Panel caption di tahap 3: pratinjau kata aktif mengikuti pemutar VO, daftar cue dengan jam, klik jam untuk melompat
- [x] Koreksi teks per baris dengan validasi jumlah kata tetap (timing tidak bisa diedit manual)
- [x] Kata berkeyakinan rendah (<0,6) ditandai agar mudah diperiksa ejaannya
- [x] Kanonis di `captions/captions.json` + manifest; format SRT disiapkan dari cue yang sama (muncul setelah render M6)
- [x] Caption otomatis gugur bila VO dibuat ulang atau naskah berubah (M2/M3)

### Hasil uji M4

- `pytest`: **32 tes lolos** (28 lama + 4 baru: pengelompokan cue, batas kata, format SRT, alur Whisper + koreksi + tolak jumlah kata salah).
- Uji browser: VO Edge → Buat caption (model tiny untuk uji) → 14 kata / 4 cue → koreksi baris pertama → Simpan → reload tetap tersimpan; klik jam melompat ke cue aktif. **Lolos.**
- E2E M1–M3 dijalankan ulang: **tetap lolos**. Lint & build bersih.
- Catatan kualitas: model tiny salah dengar "serum" → "serung" pada uji (ditandai ⚠). Model Small (default Pengaturan) jauh lebih akurat; unduhan ±466 MB hanya sekali.
- Pengaturan uji dikembalikan: provider Gemini, model Whisper Small.

## M5 — Editor & preset

- [x] Tahap 4 Editor aktif: Remotion Player memakai video + VO + caption proyek (props yang sama dengan renderer)
- [x] Rasio 9:16/16:9 × resolusi 720p/1080p; durasi hasil mengikuti VO (video lebih panjang dipotong)
- [x] Grid preset 1:1 di atas footage dengan contoh caption nyata: Clean Bold, Karaoke Highlight, Neon Promo, Minimal Product
- [x] Preset kustom: simpan tampilan saat ini, terapkan, hapus (tersimpan di SQLite)
- [x] Video: fit Penuhi/Paskan/Latar blur, fokus X/Y, perilaku video lebih pendek (tahan frame terakhir / ulangi)
- [x] Caption: ukuran (basis 720p, diskalakan otomatis ke 1080p), posisi, jarak, lebar, warna teks/kata aktif, outline, latar, huruf besar
- [x] CTA: teks bebas + saran cepat, posisi, durasi tampil di akhir, warna
- [x] Watermark: teks atau logo gambar (unggah PNG/JPG/WebP → dinormalisasi), posisi, ukuran, transparansi
- [x] Audio: volume VO, volume audio asli, musik latar (unggah ke proyek, diulang otomatis) + ducking mengikuti kata caption
- [x] Timeline Video/VO/Caption/Musik/Overlay dengan playhead dan klik-untuk-lompat (caption tidak bisa diseret)
- [x] Autosave konfigurasi editor ke manifest (API tervalidasi ketat: rasio, warna, rentang nilai)
- [x] Editor dimuat lazy — bundle awal tetap ringan

### Hasil uji M5

- `pytest`: **37 tes lolos** (32 lama + 5 baru: simpan editor, validasi rasio/warna/fokus, musik, logo watermark, CRUD preset kustom).
- Uji browser: alur penuh video→naskah→VO→caption→Editor; terapkan Neon Promo, rasio 16:9, mode blur, simpan preset kustom, unggah musik; reload dan pastikan preset kustom aktif + 1280×720. **Lolos.** Screenshot menunjukkan Player dengan latar blur, caption Neon, watermark, dan timeline lengkap.
- E2E M1–M4 dijalankan ulang: **tetap lolos**. Lint & build bersih.
- Catatan: tombol render di editor masih nonaktif berlabel "Tahap 6" — render MP4 + SRT adalah M6.

## M6 — Render & ekspor

- [x] Tombol Render aktif dengan dialog ringkasan (rasio, resolusi/dimensi, durasi hasil, preset, video, VO, caption, musik)
- [x] Render sebagai job lokal serial: Remotion CLI (H.264, concurrency 2), progres nyata per frame dari output CLI, bisa dibatalkan (pohon proses dimatikan), coba lagi dari panel
- [x] Media proyek disajikan ke renderer lewat server HTTP lokal sementara milik job (port acak + token) — renderer hanya menerima http/https
- [x] Output ditulis ke file temporer lalu diverifikasi ffprobe (dimensi harus sesuai pilihan), barulah dipindah atomik ke `renders/final-{rasio}-{resolusi}-{waktu}.mp4`
- [x] SRT dibuat dari cue kanonis yang sama dan disimpan di samping MP4; hanya tersedia setelah render sukses
- [x] Riwayat render tercatat di manifest + tabel SQLite (dimensi, durasi, ukuran, hash konfigurasi); render ulang memakai VO/caption yang ada
- [x] Kartu hasil render di Editor: pemutar MP4 final, Unduh MP4, Unduh SRT, Buka folder, daftar render sebelumnya
- [x] Prasyarat ditegakkan backend: video, voiceover, dan caption wajib ada sebelum render dimulai

### Hasil uji M6

- `pytest`: **39 tes lolos** (37 lama + 2 baru: prasyarat render ditolak dengan pesan jelas; render penuh menghasilkan MP4 720×1280 terverifikasi + SRT, tanpa file temporer tertinggal).
- Uji browser: alur penuh sampai dialog “Periksa sebelum render” → Mulai render → kartu hasil dengan pemutar video render + Unduh MP4/SRT. **Lolos.**
- E2E M1–M5 dijalankan ulang: **tetap lolos**. Lint & build bersih.
- Catatan teknis: renderer Remotion menolak `file://` dan hanya mengunduh http/https — karena itu worker menyalakan server berkas lokal sementara per job. File temporer (props/output) selalu dibersihkan, termasuk saat batal/gagal.

## M7 — Stabilisasi

- [x] **Hidrasi job setelah reload**: frontend memulihkan job terakhir per jenis dari daftar job proyek — diteruskan bila masih berjalan/queued, atau berstatus gagal/dibatalkan agar bisa dicoba lagi (render yang sudah sukses tidak dihidrasi ulang karena hasilnya sudah ada di data proyek). Berlaku untuk render (Editor), TTS, pratinjau VO, dan caption.
- [x] **Pemulihan job basi**: PID proses worker render disimpan di kolom `worker_pid` (termasuk di payload job sebagai `workerPid`). Saat backend start, `fail_stale_jobs()` membunuh sisa PID render yang tertinggal — hanya bila citra proses terverifikasi node/chrome lewat `tasklist`. File temporer render yatim (`.render-*`, `.props-*`) dibersihkan saat startup.
- [x] **Penjaga konflik satu job berat**: ganti video sumber, pindah folder, dan hapus proyek ditolak selama ada job aktif; hapus folder proyek memakai retry (5× dengan jeda) untuk kunci file sesaat khas Windows, dengan pesan yang jelas bila folder masih terkunci proses lain.
- [x] **Preflight ruang disk render**: backend memperkirakan kebutuhan ruang render dan membandingkannya dengan ruang bebas; endpoint `GET /api/projects/{id}/render/preflight`. Dialog “Periksa sebelum render” menampilkan ruang tersisa dan kebutuhan, tombol “Mulai render” nonaktif bila ruang tidak cukup. Pemeriksaan yang sama ditegakkan backend saat render dimulai.
- [x] **Publikasi render aman**: hasil render menerbitkan ulang manifest terbaru dari disk lalu hanya menambahkan entri render (caption SRT tetap memakai snapshot editor saat render dimulai), sehingga perubahan lain tidak tertimpa.
- [x] **Benchmark penuh 3 menit** (video 179 dtk, VO 178 dtk, preset clean-bold, 9:16, CPU saja, concurrency 2):

### Hasil uji M7

- Whisper **Small** pada audio 178 dtk: **97 dtk** (dinding 98,3 dtk) → 288 kata, 58 cue.
- Render 3 menit **720p** (720×1280, 178.048 ms): **775 dtk (±12 mnt 55 dtk)**, berkas 92.699.438 byte (±92,7 MB), SRT ikut terbit.
- Render 3 menit **1080p** (1080×1920, 178.048 ms): **830 dtk (±13 mnt 50 dtk)**, berkas 124.910.629 byte (±124,9 MB), SRT ikut terbit.
- `pytest`: **47 tes lolos** (39 lama + 8 baru di `test_stability_m7.py`: hidrasi/daftar job, PID & job basi, penjaga konflik, preflight disk, publikasi manifest segar, retry hapus).
- Uji browser baru `e2e-m7`: alur penuh → dialog render menampilkan ruang disk tersisa (preflight) → mulai render → **halaman dimuat ulang di tengah render**, panel progres pulih dari daftar job → render selesai, MP4 720×1280 + SRT. **Lolos.**
- E2E M1–M6 dijalankan ulang: **tetap lolos**. Lint bersih (hanya warning lama), build bersih.
- Catatan: launcher satu klik **ditunda** (belum dikerjakan). Google Cloud TTS dengan kunci asli tetap belum teruji; Edge dan import audio sudah terbukti. Cleanup skrip E2E kini me-retry penghapusan proyek uji karena folder bisa masih terkunci sesaat setelah browser/render tutup.
- Pembaruan 15 Desember 2026 — **Gemini TTS terverifikasi nyata**: SDK google-genai 3.x memakai API `v1` secara default, padahal model TTS hanya tersedia di `v1beta` (di `v1` API menolak `speechConfig` dengan 400 dan daftar model tidak memuat model TTS). Sintesis dan tes koneksi Gemini kini memakai `api_version="v1beta"`; VO nyata (suara Kore, model flash) menghasilkan audio valid 7,37 dtk dan tes koneksi menampilkan 70 model termasuk model TTS. Ditambah 2 tes regresi — total **49 tes lolos**.

## M8 — Efek & transisi Remotion

- [x] **Animasi elemen (Fase 1)** berbasis `spring`/`interpolate` Remotion: animasi caption tanpa/pop/slide naik/ketik (per kata)/karaoke bounce, animasi CTA tanpa/pop/slide naik (+ denyut halus), fade-in watermark, dan gerakan kamera diam/zoom masuk/zoom keluar/geser kiri/geser kanan — semua dikendalikan slider intensitas efek.
- [x] **Kartu intro/outro (Fase 2)** sebagai overlay di atas footage memakai `TransitionSeries` + `springTiming` dari `@remotion/transitions` dengan presentasi fade, slide kiri, slide bawah, wipe kanan, dan flip. Teks, durasi (800–5000 ms), dan transisi dapat diatur; durasi kartu dibatasi sepertiga durasi total dan **tidak mengubah durasi VO/caption**.
- [x] Kontrol baru di tab Editor bagian “Efek & animasi”; segmen intro/outro tampil di trek OVERLAY timeline; ringkasan efek muncul di dialog “Periksa sebelum render”. Tiap preset sistem membawa default efek sendiri (Clean Bold: pop; Karaoke Highlight: karaoke bounce; Neon Promo: zoom-in + intro/outro aktif; Minimal Product: slide-up lembut) dan efek ikut tersimpan di preset kustom.
- [x] Konfigurasi lama tanpa field efek tetap valid (backend dan frontend mengisi default).
- [x] **Backlog Fase 3 dicatat di PRD** bagian 7.5: progress bar/underline/badge (`@remotion/shapes` + `@remotion/paths`), stiker Lottie (`@remotion/lottie`), camera shake (`@remotion/noise`), motion blur transisi (`@remotion/motion-blur`), dan presentasi transisi lanjutan.

### Hasil uji M8

- Smoke render jalur aplikasi dengan semua efek aktif (karaoke bounce + zoom-in + intro slide-left + outro flip): **sukses**, MP4 720×1280, durasi 8.704 ms tetap mengikuti VO 8.712 ms. Frame intro card, caption karaoke, CTA slide-up, dan outro card terverifikasi visual.
- `pytest`: **52 tes lolos** (49 lama + 3 baru: default efek untuk config lama, round-trip efek termasuk intro/outro, penolakan nilai efek tidak valid).
- E2E M1–M7 dijalankan ulang: **tetap lolos**. Lint bersih (hanya warning lama), build bersih.

## M9 — Timeline multi-klip, transisi & efek per klip

Timeline lama (bar statis tanpa interaksi) diganti timeline editor sungguhan meniru pola PLANET STORY, dan proyek kini mendukung banyak klip.

- [x] **Backend klip:** manifest `clips[]` (berkas per klip di `input/clips/`, poster per klip, `sourceInMs`, durasi tampil, efek warna, gerak kamera, transisi ke klip berikutnya). Proyek lama bermigrasi otomatis menjadi satu klip dari `input/source.mp4` (ID migrasi deterministik); field `video` lama tetap disinkronkan ke klip pertama. Endpoint: `POST/PUT/DELETE /api/projects/{id}/clips`, `POST .../clips/{id}/split` — semua dijaga `require_no_active_job`, divalidasi (durasi ≥1 dtk, bagian klip tidak melewati sumber, transisi ≤ setengah klip tetangga, total ≤6 menit).
- [x] **Komposisi:** `AffiliateVideo` menerima `clips[]` dan merangkainya dengan `TransitionSeries` (cut/fade/slide/wipe/flip). Total tetap durasi VO; sisa diisi freeze/loop klip terakhir; kamera + efek warna (vivid/hangat/dingin/mono/vignette) per klip, gerak "Ikuti global" mewarisi pengaturan M8. Jalur video tunggal lama tetap ada sebagai fallback.
- [x] **Timeline UI baru:** toolbar (undo/redo, Potong `Ctrl+B`, Magnet, Segarkan, zoom 1–8×), ruler adaptif, playhead + scrub, garis snap; trek Klip (kartu ber-thumbnail: seret-ubah urutan, tarik ujung kanan untuk durasi, tombol bulat transisi di sambungan dengan popover cakupan *Sambungan ini/Semua/Acak*), Caption, Suara TTS (waveform WebAudio), Musik, Overlay (chip intro/outro/CTA bisa diubah durasinya dengan drag). "+ Tambah klip" dan drag-drop MP4 ke trek. Bagian klip melewati VO diarsir. Tinggi timeline bisa di-resize.
- [x] **Inspector tab:** Klip (kontrol per klip terpilih: nama, mulai-dari-sumber, durasi, kamera + kekuatan, efek warna, transisi) · Preset · Caption · Overlay · Efek · Audio. Undo/redo editor+klip, `Space` putar/jeda, `Delete` hapus klip. Tahap 1 kini mengelola daftar klip (multi-upload + hapus per klip).

### Hasil uji M9

- Smoke render jalur aplikasi (2 klip: vivid+zoom-in kuat → fade 0,6 dtk → warm+pan-left dari detik ke-1, sisa freeze): **sukses**, MP4 720×1280, durasi 8.704 ms tetap mengikuti VO 8.712 ms; frame klip 1, tengah transisi, klip 2, dan ekor freeze terverifikasi visual.
- `pytest`: **58 tes lolos** (52 lama + 6 baru di `test_clips_m9.py`: migrasi legacy, upload+sisip, reorder/trim/transisi, validasi, split+hapus berkas bersama, props render).
- E2E baru `e2e-m9`: unggah 2 klip di tahap 1 → timeline 2 kartu → transisi "Pudar" via tombol sambungan → efek Vivid klip 2 → render, durasi ≈ VO + SRT. **Lolos.** E2E M1–M8 dijalankan ulang: **tetap lolos** (M5 disesuaikan ke tab Audio + trek musik baru). Lint bersih (warning lama + only-export-components untuk helper timeline), build bersih.
- Catatan: proyek `msglow` milik pengguna sudah berisi 2 klip sungguhan (klip legacy + satu klip baru) dengan transisi pudar — terverifikasi tampil benar di timeline baru.
- Perbaikan UI tahap 3 (15 Desember 2026): pemilih suara diganti dari grid kartu menjadi dropdown searchable custom (`components/ui/Select.tsx`) — pencarian nama/deskripsi, navigasi keyboard (↑↓/Enter/Esc), tombol putar contoh per baris tetap ada; panel caption dipoles ringan (spacing & keterbacaan cue) tanpa mengubah perilaku. E2E m3–m7 & m9 lolos dengan interaksi dropdown baru, lint & build bersih.
- Lanjutan UI tahap 3 (15 Desember 2026): dropdown Pilih suara kini sejajar Penyedia suara dalam satu baris; contoh suara langsung berputar dari tombol play di dropdown (area pemutar "Contoh suara terpilih" dihapus; tombol baris berubah jadi stop saat berbunyi, dengan keadaan siap-putar bila autoplay ditolak browser, dan konsumsi hasil preview dijaga per ID job agar tidak tertukar dengan job lama); pilihan Model Gemini dihapus dari tahap VO — kini hanya diatur di Pengaturan kartu Penyedia voiceover (kontrol itu sudah ada di sana sebelumnya). E2E m3/m4/m9 lolos ulang, lint & build bersih.
- Editor satu layar (15 Desember 2026): mengikuti referensi PLANET STORY — video di tengah kanvas terang dengan bar kontrol custom (waktu mono, ⏮ ▶ ⏭, hint Spasi), setting & preset di kotak kanan yang menggulir sendiri (tab menempel), timeline tetap full-width di bawah; header proyek dipadatkan saat editor aktif dan footer aplikasi disembunyikan agar muat satu layar di 1080p (di viewport pendek halaman tetap menggulir dengan anggun). Kartu "Hasil render terakhir" dihapus: selama render hanya progres, setelah sukses muncul modal "Render selesai" (Unduh MP4/SRT, Buka folder, riwayat). Tombol Render pindah ke kepala kartu. E2E m5 (termasuk assertion tanpa scroll), m6, m7 (termasuk modal setelah reload), m9 lolos; lint & build bersih.
- Editor fullwidth (15 Desember 2026): halaman editor tidak lagi dibatasi 1480px — panggung video memakai seluruh lebar layar, strip judul proyek dipadatkan, dan tinggi editor dikunci ke viewport (`.app` jadi `100dvh` + rantai flex) sehingga di 1440×1080/1920×1080 `scrollHeight == innerHeight` tanpa angka ajaib. Video diperbesar dengan satuan container query (`min(100cqw, 100cqh × rasio)`) sehingga selalu setinggi mungkin tanpa merusak rasio: 9:16 kini ±255×453 px di 1920×1080 (dulu ±120×200), dan ±368×655 px saat timeline dilipat. Backdrop blur poster klip mengisi sisi kosong panggung, badge rasio/resolusi/durasi mengambang di pojok, judul "Preview final" dihapus. Timeline default 252px (bisa ditarik 160–540, otomatis ramping sampai 168px di layar pendek) + tombol lipat di handle (tersimpan di localStorage `tl-collapsed`); `.tl-body` kini benar-benar dibatasi, `.tl-scroll` menggulir internal dengan label yang ikut tersinkron, dan tepi bawahnya diberi mask pudar — track tidak lagi menembus kartu seperti sebelumnya. E2E m5 (ditambah assertion tinggi preview ≥400px + efek lipat), m6, m7, m9 lolos; lint & build bersih.

## Keputusan yang sudah dikunci

- Folder proyek default: `D:\AffiliateProjects`
- Resolusi default: 720p (1080p tersedia)
- TTS: Gemini, Google Cloud, Edge, dan import VO; provider dipilih di Pengaturan
- Generate naskah: Gemini (Cloud TTS tidak membuat teks)
- Import naskah tahap awal: paste teks
- Caption: faster-whisper Small int8 + word timestamps
- Satu job berat aktif; progress nyata; cancel & retry
