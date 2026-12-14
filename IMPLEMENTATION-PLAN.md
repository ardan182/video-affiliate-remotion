# Rencana Implementasi — Affiliate Video Studio

**Status:** Rencana MVP, belum ada source code  
**Tanggal:** 14 Desember 2026

## Aturan pengerjaan

Kerjakan satu fase sampai definisi selesainya terpenuhi sebelum menambah fitur fase berikutnya. Simpan aset proyek dan status job sejak awal. UI dapat menunjukkan state proses meskipun worker integrasi belum tersedia. Jangan membuat indikator progres palsu.

## Fase 0 — Baseline dan technical spike

- Selaraskan PRD, ADR, tech stack, arsitektur dan aturan frontend.
- Buat repo aplikasi baru dengan React + TypeScript + Vite, paket Remotion, FastAPI, dan worker Python.
- Pastikan versi Node/Python/Remotion dan lisensi cocok dengan penggunaan yang direncanakan.
- Buat technical spike singkat: Remotion Player di UI React, satu render Remotion lokal, pemanggilan Google TTS, dan faster-whisper Small pada Windows.
- Catat kebutuhan perangkat, codec, unduhan model, cara credential disimpan, dan kendala yang ditemukan.

**Selesai bila:** skeleton baru dapat dijalankan lokal dan risiko utama integration/runtime tercatat; belum perlu menyelesaikan seluruh UI.

## Fase 1 — Kerangka aplikasi dan proyek

- Buat navigasi workflow dan design system berdasarkan aturan frontend affiliate.
- Buat proyek, pilih root folder, daftar/buka/rename/pindah/hapus proyek.
- Buat penyimpanan SQLite dan manifest project.json.
- Implementasikan status proses, autosave, serta pola error/empty/loading.
- Buat workspace proyek dengan path relatif dan validasi operasi file.

**Selesai bila:** pengguna dapat membuat dan membuka proyek kosong di browser lokal; metadata bertahan setelah aplikasi dimulai ulang.

## Fase 2 — Upload MP4 dan validasi

- Buat input drag-and-drop/file picker.
- Validasi MP4 dengan FFprobe: dapat dibaca, durasi maksimal 3 menit, dimensi, rasio, codec, ukuran dan track audio.
- Salin file sumber ke folder proyek tanpa mengubah file asal.
- Tampilkan metadata dan preview sumber.

**Selesai bila:** file valid tersimpan dan metadata tampil; file invalid memberi pesan dan tidak membuat proyek dalam state rusak.

## Fase 3 — Naskah dan Google TTS

- Buat editor naskah manual/tempel dan input informasi produk untuk draft opsional.
- Tambahkan pilihan jumlah variasi serta durasi preset/custom dengan batas maksimal 3 menit.
- Buat provider adapter Google untuk draft naskah opsional dan TTS.
- Tambahkan pemilihan suara/gaya, preview audio, retry dan status credential.
- Simpan versi naskah, audio VO dan provider/model metadata di proyek.

**Selesai bila:** pengguna dapat memakai naskah ketik/tempel, membuat dan memutar VO; kegagalan provider tidak menghapus MP4 atau naskah.

## Fase 4 — Caption Whisper Small

- Unduh/cache model secara terpisah dengan status dan progres yang nyata.
- Transkripsikan VO final secara lokal dengan timing kata.
- Simpan JSON canonical dan buat panel koreksi teks.
- Tampilkan contoh caption dengan highlight kata aktif.
- Tandai caption perlu disegarkan bila VO berubah.

**Selesai bila:** caption berbahasa Indonesia/Inggris dapat dipreview; tidak ada timing manual pada UI MVP.

## Fase 5 — Editor dan preset Remotion

- Buat composition React dan integrasikan Remotion Player.
- Implementasikan empat preset awal: Clean Bold, Karaoke Highlight, Neon Promo, Minimal Product.
- Tambahkan rasio/resolusi 9:16/16:9, crop/fit, audio sumber, VO, musik, CTA, watermark dan caption.
- Tambahkan timeline untuk navigasi/preview tanpa drag timing caption.
- Pastikan preview membaca props canonical yang sama dengan renderer.

**Selesai bila:** mengubah opsi editor terlihat pada preview dan tidak memicu pembuatan ulang VO atau transkripsi.

## Fase 6 — Render dan ekspor MP4 + SRT

- Jalankan Remotion Renderer sebagai job lokal serial.
- Tampilkan tahap, progres nyata, cancel bila aman, error dan retry.
- Verifikasi output media, durasi, track audio, rasio, resolusi dan hasil crop.
- Setelah render sukses, buat SRT dari caption JSON yang dipakai versi render tersebut.
- Tampilkan pemutar, lokasi hasil, tombol buka folder dan unduhan MP4/SRT.
- Simpan riwayat render dan konfigurasi yang digunakan.

**Selesai bila:** pengguna bisa render seluruh kombinasi 9:16/16:9 dan 1080p/720p, lalu mengunduh MP4 serta SRT; SRT baru tersedia untuk versi yang rendernya berhasil.

## Fase 7 — Stabilitas dan persiapan distribusi

- Periksa retry, resume setelah restart, manajemen ruang disk, file sementara, path proyek pindah dan log yang tidak memuat credential.
- Ukur waktu render dan penggunaan CPU/RAM pada komputer target.
- Rapikan script peluncuran browser lokal untuk Windows.
- Setelah alur lokal stabil, buat keputusan packaging Electron/Tauri dan daftar runtime yang perlu dibundel.
- Linux/server tetap backlog fase lanjut dengan desain deployment tersendiri.

**Selesai bila:** workflow yang dipakai pribadi dapat dipulihkan dari kegagalan umum dan keputusan installer didukung hasil pengukuran.

## Di luar MVP

- Integrasi otomatis Google Flow.
- Publish ke TikTok atau marketplace.
- Multi-user, akun, billing dan cloud render.
- Editor timeline profesional multi-clip.
- Target dukungan Linux pada rilis lokal pertama.
- AI generatif footage atau avatar.

## Catatan validasi

Kriteria fase adalah daftar kerja dan definisi hasil. Pengujian implementasi dijalankan saat kode dibuat sesuai arahan dan kebutuhan proyek. Jangan menyimpulkan dukungan perangkat, kecepatan render, kualitas timestamp, atau API Google sebelum benar-benar dicoba pada Windows target.
