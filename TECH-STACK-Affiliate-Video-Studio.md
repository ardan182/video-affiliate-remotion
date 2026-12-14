# Tech Stack — Affiliate Video Studio

**Status:** Rekomendasi arsitektur MVP  
**Tanggal:** 14 Desember 2026  
**Pengguna awal:** Satu pengguna, pribadi  
**Platform awal:** Windows, browser lokal  
**Arah lanjutan:** Installer desktop; kemungkinan Linux dan server

## Rekomendasi

Bangun aplikasi baru dengan **React + TypeScript + Vite** untuk UI dan Remotion Player, **FastAPI** sebagai layanan lokal, **faster-whisper Small** untuk transkripsi lokal, Google API untuk TTS dan draft naskah opsional, **SQLite** untuk metadata, serta **Remotion Renderer** untuk output MP4.

Bang Story dipakai sebagai acuan visual dan pola workflow saja. Repo Affiliate Video Maker dipakai sebagai bahan analisis. Keduanya bukan basis source code. Karena Remotion dan Player berbasis React, gunakan React untuk seluruh UI agar editor dan preview tidak perlu dipisah menjadi aplikasi Vue dan React.

## Stack per lapisan

| Lapisan | Pilihan MVP | Tanggung jawab |
|---|---|---|
| Frontend | React, TypeScript, Vite | Workflow proyek, form, preset, editor, progress, preview |
| Video preview | Remotion Player dalam aplikasi React yang sama | Preview interaktif memakai composition dan props yang juga digunakan saat render |
| API lokal | Python 3.11+ dengan FastAPI, Pydantic, Uvicorn | Proyek, filesystem, validasi, konfigurasi, job, status dan panggilan provider |
| TTS dan draft opsional | Google Gemini API melalui backend | Draft naskah bila diminta dan pembuatan VO; model/provider dibuat dapat dikonfigurasi |
| Transkripsi lokal | faster-whisper, model multilingual Small, CPU int8 sebagai baseline | Caption bertimestamp dari audio VO; tidak mengirim audio ke layanan transkripsi |
| Caption internal | JSON dengan teks, waktu mulai/selesai milidetik, bahasa dan kata aktif | Sumber data caption untuk preview, render dan ekspor SRT |
| Composition dan render | React composition, Remotion Player, Node.js dan Remotion Renderer | Composition visual serta MP4 final |
| Media utility | FFmpeg dan FFprobe | Membaca metadata, mengekstrak/menyiapkan audio, validasi dan pemeriksaan output |
| Metadata | SQLite | Indeks proyek, job, preset, pengaturan dan versi render |
| Aset | Folder proyek lokal pilihan pengguna | MP4 sumber, VO, musik, watermark, caption, konfigurasi, output dan log |
| Progress | Job tunggal lokal dengan status persisten; SSE atau polling | Progres per tahap, cancel, retry dan pemulihan setelah restart |
| Peluncuran awal | Script Windows yang memulai layanan dan membuka browser di localhost | Menjalankan MVP tanpa installer |
| Installer mendatang | Evaluasi Electron terlebih dahulu | Membungkus UI dan proses lokal setelah kebutuhan runtime serta ukuran paket diukur |
| Server/Linux mendatang | API dan worker terpisah; antrean/storage terdistribusi hanya bila diperlukan | Menjalankan job pada Linux dan menampung lebih banyak proyek |

## Gambaran sistem

~~~text
Browser lokal
  └── React + Remotion Player
        │ HTTP API + SSE/polling
        ▼
  FastAPI di localhost ─── SQLite
        ├── file proyek lokal
        ├── Google API untuk teks/TTS
        ├── faster-whisper Small lokal
        └── proses Node.js Remotion Renderer
              └── MP4 final
~~~

Remotion tidak membutuhkan API AI. Remotion menerima video, audio, caption, konfigurasi preset, dan parameter render yang sudah disiapkan aplikasi; tugasnya membentuk preview dan merender komposisi video.

## Keputusan integrasi

### React dan Remotion

- Gunakan satu composition React sebagai sumber untuk Player dan hasil MP4.
- Letakkan komposisi Remotion dalam paket/workspace yang dapat dipakai UI dan renderer.
- Kirim props yang tervalidasi: sumber media, VO, caption, preset, CTA, watermark, musik, volume, crop, rasio dan resolusi.
- Jangan menerima perintah shell atau path arbitrer dari browser.
- Jalankan render sebagai job terpisah, bukan di request HTTP yang menunggu sampai selesai.

### Backend lokal

- FastAPI hanya bind ke localhost pada MVP.
- API mengatur proyek dan job, memvalidasi input, menyimpan status, serta memulai worker Python atau renderer Node.
- Pekerjaan berat berjalan di luar event loop/request UI.
- Gunakan satu job transkripsi/render aktif pada awalnya agar konsumsi sumber daya komputer terkendali.
- UI menerima status dan progres melalui SSE; gunakan polling bila SSE menyulitkan implementasi awal.

### Google TTS

Google AI Studio adalah tempat menyiapkan/menguji model dan API key, bukan UI yang akan dikendalikan otomatis oleh aplikasi. Backend lokal memanggil API resmi yang tersedia untuk akun pengguna. Jangan mengunci ID model atau daftar suara sebelum menguji akses akun dan endpoint saat implementasi.

API key hanya disimpan pada konfigurasi lokal yang tidak masuk Git, log, folder proyek yang dapat dibagikan, atau hasil render. Teks yang dikirim ke Google harus dijelaskan pada UI. Video dan audio pengguna tetap lokal.

### Whisper Small

- Gunakan faster-whisper dengan model multilingual Small.
- Mulai dari CPU int8 agar GPU tidak menjadi syarat.
- Unduh model satu kali dengan progres dan gunakan cache lokal bersama.
- Transkripsikan audio VO final, bukan audio MP4 sumber.
- Simpan word timestamps dalam JSON internal. Pengguna boleh memperbaiki teks; timing tetap otomatis.
- Ukur akurasi Bahasa Indonesia dan beban mesin pada komputer target sebelum menetapkan kebutuhan hardware.

### Preview, render dan SRT

- Preview berjalan di Remotion Player dan membaca data proyek yang sama dengan composition render.
- Renderer Node menghasilkan MP4 final. Render dijalankan satu per satu pada MVP.
- Setelah render berhasil, ekspor JSON caption yang sama menjadi SRT dan tampilkan unduhan MP4/SRT.
- Jika render gagal, pertahankan VO, caption dan konfigurasi valid agar pengguna dapat mengulang tahap yang diperlukan.
- FFmpeg/FFprobe membantu validasi dan pemeriksaan; Remotion tetap menjadi renderer komposisi utama.

## Struktur data proyek yang disarankan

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
    renders/render-001-9x16-1080.mp4
    renders/render-001-9x16-1080.srt
    logs/
~~~

Simpan path relatif untuk aset yang berada dalam folder proyek. Proses pindah proyek harus menyalin/merelokasi aset dengan aman, memperbarui metadata, dan mempertahankan sumber bila operasi gagal.

## Runtime dan distribusi

MVP memerlukan Python, Node.js yang kompatibel dengan Remotion, FFmpeg/FFprobe, browser Chromium yang kompatibel, serta unduhan pertama model Whisper. Versi runtime dikunci saat technical spike dan ditulis ke konfigurasi proyek.

Installer nantinya perlu menentukan apakah Python, Node, FFmpeg dan Chromium dikemas atau menjadi prasyarat. Model Whisper sebaiknya diunduh saat diperlukan agar ukuran installer tidak membengkak. Evaluasi Electron setelah workflow browser stabil. Linux/server menjadi fase lanjutan, bukan syarat untuk MVP.

## Trade-off dan risiko

| Pilihan | Alasan | Risiko yang perlu diukur |
|---|---|---|
| React untuk semua UI | Remotion Player dapat terintegrasi langsung | Developer perlu menjaga batas antara halaman app dan komposisi |
| FastAPI bersama worker Node | Python cocok untuk faster-whisper; Node diwajibkan Remotion | Ada dua runtime; kontrak proses/job perlu stabil |
| SQLite dan satu worker aktif | Sederhana untuk penggunaan pribadi lokal | Tidak dirancang untuk job konkuren atau banyak pengguna |
| Whisper Small CPU-first | Tidak bergantung GPU dan audio tetap lokal | Akurasi serta kecepatan bergantung mesin |
| Google API untuk TTS | Sesuai preferensi awal pengguna | Ketersediaan suara, model, kuota dan biaya harus diuji |
| Electron setelah browser MVP | Menghindari biaya packaging sebelum alur tervalidasi | Installer perlu mengelola beberapa runtime dan model |
| Remotion untuk composition/render | Preview dan ekspor memakai sistem komposisi yang sama | Render butuh resource lokal dan syarat lisensi perlu ditinjau saat distribusi berubah |

## Belum dikunci

- Model dan endpoint Google yang tersedia pada akun pengguna.
- Suara, bahasa dan parameter gaya yang benar-benar diterima provider.
- Versi Python, Node, Remotion, FFmpeg dan browser untuk paket Windows.
- Ukuran input maksimum, codec keluaran, bitrate/CRF, dan batas disk.
- Cara menyimpan secret pada Windows yang dipakai implementasi.
- Spesifikasi CPU/RAM minimum dan waktu render realistis.
- Strategi antrean/storage saat aplikasi dipindah ke server Linux.

## Kriteria teknis MVP

- UI dan Remotion Player terintegrasi dalam satu aplikasi React.
- FastAPI memvalidasi proyek dan menjalankan job lokal tanpa menahan UI.
- TTS Google berhasil tanpa membocorkan credential.
- Whisper Small menghasilkan timing caption dari VO secara lokal.
- Preview dan render membaca konfigurasi composition yang sama.
- Render mendukung 9:16 dan 16:9 dalam pilihan 1080p/720p.
- MP4 dan SRT tersimpan dalam folder proyek; SRT dapat diunduh setelah render sukses.
- Status job dapat dipantau, dibatalkan bila memungkinkan, dan dicoba ulang tanpa menghapus aset yang valid.
