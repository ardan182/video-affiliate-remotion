# Arsitektur — Affiliate Video Studio

**Status:** Baseline untuk MVP lokal  
**Tanggal:** 14 Desember 2026

## Batas sistem

Aplikasi adalah workflow lokal untuk satu pengguna. Browser menampilkan UI React dan Remotion Player. FastAPI mengelola proyek dan job di localhost. Media utama tetap berupa file pada folder proyek. Google menerima teks yang diperlukan untuk TTS atau draft naskah bila pengguna memilihnya. Whisper membaca VO secara lokal. Node/Remotion menghasilkan MP4.

~~~text
Pengguna
  │
  ▼
Browser: React workflow + Remotion Player
  │ HTTP / SSE
  ▼
FastAPI lokal ───── SQLite
  ├── manajemen folder proyek dan aset
  ├── Google API adapter (naskah opsional dan TTS)
  ├── worker faster-whisper Small (lokal)
  └── Node Remotion Renderer
         └── MP4 final
~~~

Server web hanya bind ke localhost. Aplikasi tidak boleh membuka akses jaringan lokal tanpa keputusan dan opt-in terpisah.

## Alur end-to-end

1. **Proyek:** buat proyek, tentukan nama dan folder tujuan; simpan metadata dasar.
2. **Video:** pilih MP4, validasi file dengan FFprobe, salin ke folder proyek, simpan metadata seperti durasi, dimensi, rasio dan audio.
3. **Naskah:** pengguna menulis atau menempelkan teks, atau meminta draft Google dari data produk; pengguna mengedit dan memilih naskah final.
4. **VO:** pengguna memilih bahasa, suara dan gaya penyampaian; FastAPI meminta Google membuat audio, menyimpan hasil dan metadata provider.
5. **Caption:** faster-whisper Small membaca audio VO, menyimpan kata serta timestamp ke JSON. Pengguna dapat memperbaiki teks, bukan timing manual.
6. **Editor:** pilih preset Remotion dan sesuaikan crop, rasio/resolusi, caption, CTA, watermark, audio sumber dan musik. Preview memakai composition React yang sama dengan renderer.
7. **Render:** pengguna meninjau ringkasan output lalu memulai render. Node/Remotion merender MP4 dengan progres.
8. **Ekspor:** hanya setelah render berhasil, sistem mendaftarkan versi render dan membuat SRT dari caption JSON yang digunakan. Pengguna dapat memutar hasil serta mengunduh MP4/SRT.

## Tahap job

Label UI berbahasa Indonesia. Job menyimpan status, waktu mulai/selesai, pesan, error yang aman, dan referensi output.

~~~text
Menunggu
→ Memvalidasi video
→ Menyiapkan naskah
→ Membuat VO
→ Membuat caption lokal
→ Siap dipreview
→ Merender
→ Selesai
~~~

Status akhir tambahan: Gagal, Dibatalkan. Tampilkan persentase hanya bila proses menyediakan nilai nyata. Jika hanya tahap yang diketahui, gunakan nama tahap dan indikator berjalan.

Setiap job punya ID, project ID, jenis tahap, status, progress opsional, input version/hash, output paths, timestamps, dan pesan error yang sudah dibersihkan dari secret/path sensitif. Simpan job sebelum proses panjang dimulai agar UI dapat mengambil status setelah reload.

## Batas tanggung jawab

| Komponen | Tanggung jawab | Tidak bertanggung jawab |
|---|---|---|
| React UI | Input, validasi awal, editor, preview, status dan konfirmasi | Menyimpan secret atau menjalankan job berat di tab browser |
| FastAPI | Validasi otoritatif, filesystem, metadata, provider, job dan progress | Menyusun komposisi visual per frame |
| Google adapter | Panggilan TTS/draft dan normalisasi error provider | Membaca video/audio pengguna |
| Whisper worker | Transkripsi lokal dan word timestamps untuk VO | Menghasilkan VO atau mengubah timing karena edit teks sederhana |
| Remotion Player | Preview composition di browser | Menjalankan AI atau menganggap preview sebagai file final |
| Remotion Renderer | Merender MP4 dari props dan assets tervalidasi | Membuat naskah, VO, caption otomatis atau memanggil API AI |
| FFmpeg/FFprobe | Inspeksi, ekstraksi dan pemeriksaan media | Menggantikan Remotion sebagai renderer utama MVP |
| SQLite | Indeks dan state yang perlu bertahan | Menyimpan binary video/audio besar |

## Struktur folder proyek

~~~text
AffiliateProjects/
  project-slug/
    project.json
    input/source.mp4
    script/drafts.json
    audio/voiceover.wav
    audio/music/
    captions/words.json
    branding/watermark.png
    renders/
      render-001-9x16-1080.mp4
      render-001-9x16-1080.srt
    logs/
~~~

Nama file final sebaiknya menyertakan ID versi, rasio dan resolusi. Sumber asli tidak ditimpa. Path relatif dipakai untuk aset di dalam proyek. Aset eksternal disalin ke proyek atau diberi status missing saat proyek dibuka. Folder proyek dapat dipindah; pembaruan metadata hanya dianggap sukses setelah semua file tervalidasi di lokasi baru.

API key tidak disimpan di project.json. Gunakan penyimpanan credential OS atau konfigurasi lokal privat yang dikecualikan dari Git dan proses ekspor proyek.

## Data dan invalidasi tahap

Ubah tahap hanya jika inputnya berubah. Simpan metadata hash/version pada setiap hasil agar aplikasi tahu kapan output perlu dibuat ulang.

| Perubahan pengguna | Tahap yang perlu diperbarui |
|---|---|
| Ganti MP4 sumber | Validasi, preview, komposisi render; VO/caption dipertahankan hanya setelah pengguna mengonfirmasi bahwa naskah masih sesuai |
| Edit/pilih ulang naskah | TTS, caption, preview dan render |
| Ganti suara, bahasa atau gaya VO | TTS, caption, preview dan render |
| Koreksi teks caption | Preview dan render; timing tetap |
| Ganti preset, CTA, watermark, crop, rasio, resolusi atau volume | Preview dan render; VO/caption tetap |
| Ganti musik | Preview dan render; VO/caption tetap |
| Hanya render ulang tanpa perubahan komposisi | Render baru; gunakan kembali input sah |

SRT adalah artefak yang terkait dengan versi render. Perubahan caption menghasilkan SRT baru setelah render baru berhasil.

## Kegagalan dan pemulihan

- Simpan output tahap yang selesai secara atomik dan jangan menghapus output valid saat retry.
- Kesalahan TTS, Whisper, file, dan renderer harus memiliki tahap dan aksi berikutnya yang jelas.
- Retry dimulai dari tahap gagal bila dependensi sebelumnya tidak berubah.
- Cancel tidak menghapus MP4 sumber, VO atau caption yang sudah selesai.
- Saat aplikasi dibuka ulang, daftar proyek serta job terakhir dapat dibaca dari SQLite dan file proyek.
- Bila output parsial render gagal, simpan dalam lokasi temporary dan hapus/arsipkan hanya setelah status job tercatat.

## Kontrak antarkomponen

Rute dan bentuk API final ditentukan saat implementasi, tetapi kemampuan logis minimum meliputi:

- Proyek: buat, daftar, buka, rename, pindah, hapus dengan konfirmasi.
- Media: upload, validasi, metadata dan akses preview lokal.
- Workflow: simpan draft, generate VO, transkripsi VO, simpan koreksi caption.
- Editor: load/save konfigurasi preset dan props composition.
- Job: mulai, baca status/progress, batalkan dan retry.
- Render: daftar versi, lokasi output dan status SRT.

API hanya menerima project ID dan aset yang terdaftar. Backend memetakan path internal; browser tidak mengirim arbitrary filesystem path atau command renderer.

## Pertimbangan server kelak

Pertahankan batas antara API, job, worker Whisper, renderer dan storage supaya worker dapat dipindah ke Linux. Jangan tambahkan Redis, object storage atau autentikasi multi-user ke MVP lokal. Saat beralih ke server, lakukan desain ulang untuk autentikasi, isolasi data, antrean persisten, file besar, retensi, secret management, observability, biaya dan lisensi.
