# ADR-001 — Aplikasi terpisah dengan UI React dan Remotion

**Status:** Diterima untuk baseline MVP  
**Tanggal:** 14 Desember 2026

## Konteks

Produk ini mengolah MP4 dari Google Flow menjadi video affiliate dengan naskah, voiceover, caption, preset visual, editor dan render. Workflow produk berbeda dari Bang Story. Remotion memakai React untuk composition dan Player. MVP berjalan lokal di Windows melalui browser; installer dan server dipertimbangkan kemudian.

## Keputusan

1. Buat aplikasi Affiliate Video Studio sebagai proyek baru. Jangan menjadikan repo Affiliate Video Maker atau Bang Story sebagai basis source code.
2. Gunakan Bang Story sebagai referensi visual dan pola workflow. Bangun ulang token, komponen, dan interaksi yang diperlukan dalam aplikasi baru; jangan mengimpor kode komponen Bang Story.
3. Gunakan React + TypeScript untuk UI supaya Remotion Player dan editor memakai satu runtime frontend.
4. Gunakan FastAPI lokal untuk API/orchestrator, SQLite untuk metadata, faster-whisper Small lokal untuk caption, dan Node.js/Remotion Renderer untuk output MP4.
5. Gunakan Google API untuk TTS; pembuatan draft naskah dengan Google bersifat opsional. Credential hanya di backend lokal.
6. Mulai dari browser lokal Windows. Evaluasi Electron sebagai installer setelah workflow MVP berjalan. Linux dan server adalah fase berikutnya.
7. Sediakan MP4 final dan SRT setelah render berhasil; pengguna dapat mengunduh keduanya.

## Konsekuensi

- Tidak ada rewrite atau integrasi langsung dengan kode Bang Story maupun Affiliate Video Maker.
- React dan Remotion Player bisa berbagi komponen UI/preview secara langsung.
- Backend menjalankan Python dan Node.js; kontrak job antara keduanya perlu didokumentasikan.
- Remotion tidak membuat naskah, VO atau transkripsi dan tidak memerlukan API AI. Ia merender media dan konfigurasi yang telah disiapkan aplikasi.
- Perubahan keputusan besar dicatat sebagai ADR berikutnya, bukan hanya diubah diam-diam dalam implementasi.

## Alternatif yang dipertimbangkan

### Melanjutkan repo Affiliate Video Maker

Tidak dipilih sebagai basis. Struktur dan keputusan teknis repo tersebut belum diaudit sebagai codebase yang akan dipakai. Repo tetap berguna sebagai referensi analisis awal.

### Menjadikan Bang Story sebagai fork

Tidak dipilih. Bang Story punya produk dan workflow berbeda; yang dibutuhkan dari sana adalah pola tampilan dan alur langkah, bukan kode aplikasi.

### Vue untuk aplikasi dan React untuk Remotion

Tidak dipilih untuk aplikasi baru. Ini membuat dua frontend surface yang harus dihubungkan. React menyatukan workflow, Player dan composition.

### Mengganti Remotion dengan FFmpeg untuk komposisi final

Tidak dipilih untuk baseline karena pengguna meminta kumpulan gaya dan editor Remotion. FFmpeg/FFprobe tetap boleh digunakan untuk pemeriksaan dan utilitas media.
