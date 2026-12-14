# PRD — Aplikasi Video Affiliate dari MP4 ke Video Final

**Status:** Draft v1.1  
**Tanggal:** 14 Desember 2026  
**Pemilik produk:** Pengguna pribadi  
**Platform awal:** Aplikasi web lokal di Windows  
**Arah jangka panjang:** Bisa dipindahkan ke server; dukungan Linux dipertimbangkan kemudian

## 1. Ringkasan produk

Aplikasi ini membantu membuat video affiliate siap publikasi dari video MP4 yang sudah dibuat di Google Flow. Pengguna menyiapkan naskah voiceover, membuat atau menempelkan teks, menghasilkan suara melalui Google TTS, membuat caption bertimestamp menggunakan Whisper small secara lokal, memilih preset visual Remotion, meninjau preview, lalu merender video final.

Pengguna mengelola proyek dan aset dalam folder lokal yang dapat dipilih. Hasil render berupa MP4 dan file SRT. Aplikasi versi awal berjalan di komputer Windows melalui browser; proses AI dan render dijalankan dari aplikasi lokal dengan progres tiap tahap.

## 2. Masalah dan peluang

MP4 dari Google Flow belum memiliki narasi promosi dan caption yang sinkron. Menyelesaikan video secara manual membutuhkan beberapa aplikasi, langkah ekspor-impor, dan koreksi berulang. Aplikasi ini menyatukan alur tersebut dalam satu proyek, menyediakan gaya video yang bisa dipakai ulang, dan mempertahankan kendali pengguna atas naskah, aset, dan hasil akhir.

## 3. Sasaran dan indikator keberhasilan

### Sasaran

- Mengubah satu MP4 Flow menjadi video affiliate dengan VO dan caption tanpa perlu merakit semuanya secara manual di editor video.
- Memungkinkan naskah dibuat dengan AI atau ditempel dari sumber lain.
- Menyediakan pilihan gaya video siap pakai yang bisa diubah dan disimpan ulang sebagai preset.
- Menjaga video dan model Whisper tetap diproses secara lokal, kecuali permintaan naskah dan TTS yang dikirim ke Google.
- Menyimpan proyek, aset, versi, MP4, dan SRT dalam folder proyek yang dipilih pengguna.

### Indikator keberhasilan MVP

- Pengguna dapat menyelesaikan alur upload hingga MP4 final tanpa memakai aplikasi editor video lain.
- Status setiap tahap terlihat; kegagalan menampilkan penyebab dan menyediakan tindakan coba ulang.
- MP4 final memiliki rasio, resolusi, dan sinkronisasi audio-caption sesuai pilihan.
- Proyek dapat dibuka kembali, diedit, dipindahkan, dan dihapus tanpa menghilangkan file proyek secara diam-diam.
- Waktu render aktual dicatat untuk menetapkan ekspektasi berdasarkan perangkat; target waktu tertentu ditentukan setelah uji pada komputer pengguna.

## 4. Pengguna dan skenario

**Pengguna utama:** satu orang, untuk kebutuhan pribadi. Video dapat dipakai dalam aktivitas affiliate.

**Skenario utama:**

1. Pengguna membuat proyek baru, memilih folder proyek, dan mengunggah MP4 dari Google Flow.
2. Pengguna menulis naskah sendiri, menempelkan naskah eksternal, atau meminta Google membuat beberapa draft dari informasi produk.
3. Pengguna memilih draft, suara, dan gaya penyampaian; aplikasi membuat VO melalui Google TTS.
4. Aplikasi mentranskripsikan VO dengan Whisper small lokal, membuat caption kata-per-kata dengan timing otomatis, dan menampilkan preview.
5. Pengguna memilih preset Remotion, mengatur musik, CTA, watermark, rasio/resolusi, dan audio asli video.
6. Pengguna melihat preview final. Setelah siap, pengguna menekan Render.
7. Aplikasi menampilkan progres render, lalu menyimpan MP4 dan SRT di folder proyek.

## 5. Ruang lingkup

### Termasuk dalam MVP

- Web app lokal untuk Windows; satu pengguna.
- Proyek berbasis satu MP4 sumber, durasi maksimum awal 3 menit.
- Informasi produk dan naskah manual atau draft AI.
- Google untuk pembuatan draft naskah (opsional) dan Google TTS (wajib untuk pembuatan VO pada MVP).
- Bahasa Indonesia dan Inggris.
- Pilihan jumlah variasi naskah dan target durasi; preset umum seperti 30 detik dan 1 menit, serta durasi custom dalam detik atau menit, dengan batas 3 menit.
- Pemrosesan Whisper small di komputer pengguna.
- Caption kata-per-kata dengan kata aktif disorot; teks caption dapat dikoreksi, timing tetap otomatis.
- Pilihan dan pengeditan preset Remotion, termasuk simpan preset buatan.
- Preview komposisi final dan render terpisah.
- Output MP4 H.264/AAC dan SRT.
- Manajemen folder/proyek: buat, buka, ubah, pindahkan, hapus; folder akar dapat diatur.
- Tampilan progres per tahap; pembatalan dan percobaan ulang job.
- Pilihan rasio 9:16 atau 16:9, masing-masing pada 1080p atau 720p.
- Toggle/volume audio sumber, musik latar dengan auto-ducking, CTA, watermark, dan animasi.
- Ketahanan arsitektur untuk pemindahan ke server di tahap berikutnya.

### Tidak termasuk MVP

- Menghasilkan footage Google Flow secara otomatis atau mengendalikan Google Flow.
- Publikasi otomatis ke TikTok, Shopee Video, Instagram, atau YouTube.
- Multi-user, akun pelanggan, billing, atau aplikasi publik.
- Dukungan Linux sebagai target lokal pada rilis pertama.
- Editor timeline multi-clip lengkap seperti editor video profesional.
- Pembuatan avatar atau video generatif dari teks.
- Subtitle multi-bahasa hasil terjemahan otomatis.

## 6. Alur produk

```text
Proyek baru / folder proyek
        ↓
Unggah dan validasi MP4 Flow
        ↓
Isi data produk + tulis/tempel/generate draft naskah
        ↓
Pilih variasi, target durasi, suara, dan gaya penyampaian
        ↓
Generate VO Google → dengarkan/ulang bila perlu
        ↓
Whisper small lokal → caption kata-per-kata bertimestamp
        ↓
Pilih preset Remotion + atur caption/CTA/watermark/musik/audio
        ↓
Preview final
        ↓
Render Remotion → MP4 final + SRT di folder proyek
```

Setiap tahap harus menyimpan hasilnya sebagai aset proyek. Mengubah tampilan, CTA, musik, watermark, rasio, atau resolusi tidak boleh memaksa pengguna mengulang pembuatan VO atau transkripsi.

## 7. Kebutuhan fungsional

Prioritas: **P0** wajib untuk MVP, **P1** penting setelah alur inti stabil, **P2** lanjutan.

### 7.1 Proyek dan berkas

- **P0 — Membuat proyek:** pengguna memberi nama proyek dan memilih lokasi folder akar atau lokasi proyek.
- **P0 — Mengunggah MP4:** menerima MP4; menampilkan nama, ukuran, durasi, resolusi, rasio, codec, dan status audio.
- **P0 — Validasi:** menolak file rusak/tidak didukung dan video di atas 3 menit dengan pesan yang jelas. Batas ukuran berkas dikonfigurasi setelah spesifikasi komputer diketahui.
- **P0 — Folder proyek:** simpan input, naskah, audio, caption, setelan, dan hasil render dalam folder proyek. Jangan menimpa atau menghapus sumber asli saat render ulang.
- **P0 — Manajemen:** buka, ubah nama, edit, pindahkan, dan hapus proyek. Konfirmasi sebelum penghapusan; jelaskan berkas yang ikut dihapus.
- **P1 — Riwayat versi:** simpan versi hasil render dan asosiasi konfigurasi yang menghasilkan versi tersebut.
- **P1 — Buka lokasi:** tombol membuka folder proyek/hasil di Windows Explorer.

### 7.2 Naskah dan informasi produk

- **P0 — Input produk:** nama produk, deskripsi, manfaat, target pembeli, dan harga/promo opsional.
- **P0 — Sumber naskah:** pengguna dapat mengetik, menempelkan naskah dari sumber lain, atau meminta draft dari Google.
- **P0 — Variasi:** jumlah variasi dapat dipilih pengguna.
- **P0 — Durasi target:** pilihan preset (minimal 30 detik dan 1 menit) serta durasi custom dalam detik/menit; batas MVP 3 menit.
- **P0 — Edit dan pilih:** draft dapat diedit sebelum dipakai TTS; satu draft dipilih untuk proyek/hasil render.
- **P0 — Validasi naskah:** tampilkan perkiraan durasi sebelum TTS. Setelah TTS, tampilkan durasi audio sesungguhnya.
- **P1 — Pengamanan klaim:** AI diminta hanya memakai fakta produk yang diisi; tampilkan pengingat agar pengguna memeriksa klaim, harga, dan promo sebelum render.

### 7.3 Google TTS dan VO

- **P0 — Penyedia:** Google TTS melalui API yang tersedia untuk akun pengguna; API key disimpan lokal dan tidak dikirim ke browser atau log.
- **P0 — Suara:** pengguna memilih suara dari opsi yang tersedia pada integrasi Google yang dipakai.
- **P0 — Gaya penyampaian:** pilihan gaya seperti santai, energik, meyakinkan, atau informatif diterapkan pada prompt/parameter yang didukung model.
- **P0 — Preview VO:** setelah dibuat, audio dapat diputar, dibuat ulang, atau diterima untuk tahap caption.
- **P0 — Bahasa:** Indonesia dan Inggris.
- **P0 — Error:** tampilkan error provider tanpa membocorkan API key; sediakan coba ulang.
- **P1 — Pengaturan API:** halaman lokal untuk mengisi, menguji, mengganti, dan menghapus API key; rahasia tidak masuk backup proyek kecuali dienkripsi dengan persetujuan pengguna.

### 7.4 Caption Whisper

- **P0 — Runtime:** Whisper small berjalan lokal setelah model tersedia di komputer. Unduhan model pertama kali dijelaskan kepada pengguna dan progresnya ditampilkan.
- **P0 — Input transkripsi:** gunakan audio VO final, bukan audio sumber MP4, agar caption sesuai narasi yang terdengar.
- **P0 — Timing:** buat timestamp otomatis dan tampilkan caption kata-per-kata; kata yang sedang diucapkan mendapat highlight.
- **P0 — Bahasa:** Indonesia dan Inggris; gunakan bahasa yang dipilih untuk naskah/VO atau deteksi otomatis jika didukung dengan andal.
- **P0 — Koreksi teks:** pengguna boleh memperbaiki kata yang salah; timing tetap berasal dari transkripsi. Jika perubahan jumlah kata menyebabkan ketidaksesuaian, aplikasi memberi peringatan atau menjalankan alignment ulang secara lokal.
- **P0 — Ekspor:** SRT dihasilkan dari timestamp yang sama dan tersedia setelah render video berhasil.
- **P1 — Pemeriksaan:** tandai kata berkeyakinan rendah bila runtime menyediakan confidence, khususnya nama produk dan merek.

### 7.5 Preset dan komposisi Remotion

- **P0 — Preset awal:** empat pilihan awal yang dipilih pengguna: Clean Bold, Karaoke Highlight, Neon Promo, dan Minimal Product.
- **P0 — Komponen preset lengkap:** aturan caption, CTA, watermark, musik, dan animasi. Setiap preset memberi nilai awal; elemen tetap bisa disesuaikan per proyek.
- **P0 — Preset kustom:** pengguna dapat mengubah preset dan menyimpan salinan dengan nama baru. Perubahan preset kustom tidak menimpa preset sistem.
- **P0 — Caption:** posisi dan gaya dapat diatur; default mempertahankan highlight kata aktif.
- **P0 — CTA:** pengguna dapat mengetik sendiri atau memilih CTA dari daftar. Default muncul pada 3–5 detik terakhir; pengguna dapat mengubah teks, tampilan, posisi, dan durasi tampil.
- **P0 — Watermark:** logo gambar atau teks; toggle aktif/nonaktif; kontrol dinamis per proyek seperti posisi, ukuran, opacity, dan durasi.
- **P0 — Musik:** unggah track untuk proyek atau pilih dari koleksi musik lokal; toggle dan volume. Musik otomatis mengecil saat VO berbicara (ducking), lalu pulih pada jeda.
- **P0 — Audio asli:** pengguna dapat mematikan atau mempertahankan audio MP4; bila dipertahankan, volume dapat disetel. Default disarankan mati agar tidak bertabrakan dengan VO.
- **P0 — Fit/crop:** jika rasio sumber berbeda dari rasio output, preview menunjukkan hasil crop/fit. Pengguna dapat memilih fill/crop, contain dengan latar, atau latar blur; jangan memotong subjek tanpa preview.
- **P0 — Preview:** preview komposisi final dapat dimainkan sebelum render. Preview dan render memakai komposisi, aset, serta parameter yang sama.
- **P1 — Penempatan:** kontrol posisi CTA/caption/watermark dengan batas area aman platform.
- **P0 — Efek & animasi (M8):** animasi caption (tanpa/pop/slide naik/ketik/karaoke bounce), animasi CTA (tanpa/pop/slide naik), gerakan kamera (diam/zoom masuk/zoom keluar/geser kiri/geser kanan), dan intensitas efek — semuanya memakai util animasi Remotion (`spring`, `interpolate`, `@remotion/transitions`) dan tersimpan per proyek/preset kustom. Setiap preset sistem memberi default efek sendiri.
- **P0 — Kartu intro/outro (M8):** layar pembuka/penutup sebagai overlay di atas footage dengan transisi Remotion (fade, slide, wipe, flip; `TransitionSeries` + `springTiming`). Durasi kartu tidak mengubah durasi VO/caption; durasi kartu dibatasi sepertiga durasi total agar footage tetap terlihat.
- **P0 — Multi-klip (M9):** proyek dapat berisi banyak klip video yang disusun berurutan di timeline. Setiap klip menyimpan berkas sendiri (`input/clips/`), titik mulai sumber, durasi tampil, efek warna, gerak kamera, dan transisi ke klip berikutnya. Proyek lama dengan satu video bermigrasi otomatis menjadi satu klip.
- **P0 — Timeline editor (M9):** trek Klip (thumbnail, seret-ubah urutan, tarik ujung untuk durasi), Caption, Suara TTS (waveform), Musik, dan Overlay (chip intro/outro/CTA/watermark yang bisa diubah durasinya). Tombol bulat di setiap sambungan membuka pemilih transisi (potong, pudar, geser, sapuan, balik) dengan cakupan sambungan ini/semua/acak. Dilengkapi zoom, magnet, undo/redo, potong di playhead, dan drag-drop file MP4 ke timeline.
- **P0 — Durasi multi-klip (M9):** total video tetap mengikuti VO. Transisi non-potong meng-overlap sambungan; sisa setelah klip terakhir diisi freeze/loop sesuai pengaturan; bagian klip yang melewati batas VO ditandai arsir di timeline dan tidak ikut render.

#### Backlog efek Fase 3 (belum dikerjakan)

- **Progress bar / underline / badge** digambar bertahap memakai `@remotion/shapes` + `@remotion/paths` (mis. progress menonton, underline kata kunci).
- **Stiker Lottie** (`.json`) untuk panah/stiker promo memakai `@remotion/lottie`, lengkap dengan unggahan berkas per proyek.
- **Camera shake** halus (handheld) memakai `@remotion/noise`.
- **Motion blur pada transisi** memakai `motionBlur` di `@remotion/transitions` / `@remotion/motion-blur` — paling mahal di waktu render, hanya sebagai opsi opt-in.
- **Efek per-scene lanjutan:** zoom-blur, iris, clock-wipe, cube, dan crosswarp dari `@remotion/transitions` untuk kartu intro/outro atau pemisah bab.

### 7.6 Durasi dan sinkronisasi media

- **P0 — VO lebih panjang dari video:** per proyek pengguna memilih salah satu: loop footage sampai VO selesai atau tahan frame terakhir sampai VO selesai.
- **P0 — Video lebih panjang dari VO:** potong video agar berakhir bersama VO.
- **P0 — Durasi final:** mengikuti durasi audio VO setelah footage disesuaikan.
- **P0 — Validasi:** sebelum render, periksa bahwa video, VO, caption, musik, dan CTA memiliki rentang waktu yang valid.

### 7.7 Render dan ekspor

- **P0 — Tombol terpisah:** Preview dan Render adalah tindakan berbeda; tidak ada render final tanpa tindakan pengguna.
- **P0 — Rasio/resolusi:**
  - 9:16: 1080×1920 atau 720×1280.
  - 16:9: 1920×1080 atau 1280×720.
- **P0 — Output:** MP4 H.264 dengan audio AAC; preset encoding dapat disesuaikan berdasar benchmark lokal.
- **P0 — Progres tahap:** tampilkan validasi, VO, Whisper, persiapan komposisi, render, dan penyimpanan output. Bagian yang sudah selesai tetap terlihat.
- **P0 — Kontrol job:** pengguna dapat membatalkan proses yang sedang berjalan dan mencoba ulang tahap yang gagal tanpa kehilangan aset tahap sebelumnya.
- **P0 — Artefak:** setelah render sukses, sediakan pemutar/preview, lokasi MP4, tombol unduh/buka folder, dan SRT.
- **P0 — Error:** tampilkan pesan yang menjelaskan tahap gagal dan tindakan berikutnya. Simpan log teknis lokal tanpa API key atau isi rahasia.
- **P1 — Render ulang:** gunakan kembali VO dan caption yang ada ketika hanya properti visual/ekspor berubah.

### 7.8 Progres, antrean, dan pemulihan

- **P0 — Job status:** status tersimpan agar aplikasi dapat memulihkan tampilan setelah browser ditutup atau proses lokal restart.
- **P0 — Antrean lokal:** satu render berat berjalan pada satu waktu untuk menghindari kehabisan memori; job lain menunggu dengan status antre.
- **P0 — Status:** menunggu, validasi, membuat naskah, membuat VO, transkripsi, siap preview, rendering, selesai, gagal, dibatalkan.
- **P1 — Resume:** setelah restart, tandai job yang terhenti dan tawarkan lanjut dari tahap terakhir yang memiliki aset valid.

## 8. Aturan bisnis

1. **Sumber video:** satu MP4 per proyek dalam MVP.
2. **Durasi:** MP4 sumber dan VO tidak boleh melebihi 3 menit untuk MVP. Pengaturan yang lebih tinggi memerlukan keputusan dan benchmark tersendiri.
3. **Pilihan bahasa:** Indonesia atau Inggris untuk naskah/VO/caption.
4. **VO:** hanya VO yang sudah disetujui pengguna yang menjadi input transkripsi dan preview akhir.
5. **Caption:** timing dibuat otomatis oleh Whisper small; editor teks tidak memberi kontrol manual per waktu di MVP.
6. **Final duration:** durasi VO menentukan panjang output; video yang lebih panjang dipotong, video yang lebih pendek disesuaikan menurut pilihan proyek.
7. **Render:** pengguna harus dapat melihat preview dan menekan Render secara eksplisit.
8. **SRT:** tersedia setelah MP4 final berhasil dibuat.
9. **Aset asli:** file sumber tidak pernah diubah oleh proses render.
10. **Penggunaan layanan cloud:** naskah yang dikirim untuk draft AI dan teks VO yang dikirim untuk TTS meninggalkan komputer ke Google; aplikasi menjelaskan ini sebelum penggunaan pertama.

## 9. Data dan struktur folder

Usulan struktur folder proyek:

```text
AffiliateProjects/
  nama-proyek/
    project.json atau project.db
    input/
      source.mp4
    script/
      selected-script.txt
      drafts.json
    audio/
      voiceover.mp3
      music/                 # bila musik disalin ke proyek
    captions/
      captions.json         # timestamp kata, format internal
      captions.srt
    branding/
      watermark.png         # bila logo disalin ke proyek
    renders/
      final-9x16-1080p.mp4
    logs/
      render-job.log
```

Format internal caption sebaiknya menyimpan teks, waktu awal/akhir dalam milidetik, kata aktif, dan bahasa. SRT diekspor dari format internal agar timestamp sama dengan tampilan Remotion.

Pengguna dapat mengatur folder akar proyek. File font, musik, watermark, dan video eksternal sebaiknya disalin ke folder proyek atau dicatat dengan jalur yang tervalidasi; UI menjelaskan konsekuensi saat proyek dipindahkan. Perintah pindah proyek harus memperbarui referensi jalur secara atomik dan tidak menghapus sumber jika operasi gagal.

## 10. Arsitektur produk yang disepakati

Aplikasi dibuat sebagai proyek baru yang terpisah. Repo Affiliate Video Maker dan Bang Story hanya menjadi referensi analisis; keduanya bukan basis source code. Keputusan rinci dicatat dalam [ADR-001](ADR-001-architecture-decisions.md), [tech stack](TECH-STACK-Affiliate-Video-Studio.md), dan [arsitektur sistem](ARCHITECTURE.md).

- **Frontend:** React + TypeScript + Vite. Remotion Player berada dalam aplikasi React yang sama sehingga UI, preview, dan composition menggunakan satu aplikasi React.
- **API lokal:** FastAPI di localhost untuk proyek, filesystem, konfigurasi, pemanggilan provider, job, dan progress.
- **Naskah dan TTS:** Google API dipanggil dari backend lokal. Draft naskah dari Google bersifat opsional; pengguna tetap dapat menulis atau menempelkan naskah. Simpan API key secara lokal dan jangan masukkan ke frontend, log, atau folder proyek yang dibagikan.
- **Caption:** faster-whisper model multilingual Small berjalan lokal pada audio VO. Simpan teks dan word timestamps dalam JSON internal; timing otomatis dan teks dapat dikoreksi pengguna.
- **Composition dan render:** Remotion React composition dan Player untuk preview; Node.js Remotion Renderer membuat MP4 lokal. Remotion tidak membuat naskah, VO, transkrip, dan tidak memerlukan API AI.
- **Metadata dan media:** SQLite untuk indeks proyek/job/preset/riwayat; file media tetap di folder proyek pilihan pengguna dengan path relatif bila memungkinkan.
- **Utilitas media:** FFmpeg/FFprobe untuk inspeksi, validasi, penyiapan audio, dan pemeriksaan output; Remotion tetap menjadi renderer composition utama.
- **Job:** satu job transkripsi/render aktif pada MVP; status tersimpan, dapat dipantau, dan retry tidak menghapus aset tahap sebelumnya.
- **Tahap awal:** aplikasi berjalan melalui browser lokal Windows. Bind ke localhost dan jangan terekspos ke jaringan tanpa opt-in.
- **Installer:** evaluasi Electron setelah alur browser lokal stabil dan runtime/ukuran paket diukur. Linux dan deployment server menjadi fase berikutnya.
- **Lisensi dan layanan:** sebelum packaging atau deployment, verifikasi syarat Remotion terkini dan model/endpoint Google yang benar-benar tersedia pada akun pengguna.

Pilihan output MVP: 9:16 pada 1080×1920 atau 720×1280; 16:9 pada 1920×1080 atau 1280×720. Preview dan renderer harus membaca konfigurasi composition yang sama.


## 11. Kebutuhan nonfungsional

- **Privasi:** MP4, VO, dan Whisper diproses lokal. Hanya data yang diperlukan untuk naskah AI/TTS dikirim ke Google; beri pemberitahuan yang jelas.
- **Keamanan rahasia:** API key tersimpan di konfigurasi lokal yang tidak masuk Git, log, proyek yang dipindahkan, atau hasil render.
- **Keandalan:** kegagalan satu tahap tidak menghapus aset valid dari tahap sebelumnya.
- **Respons UI:** pekerjaan panjang tidak memblokir UI; progres dapat dipantau dari browser.
- **Kualitas media:** hasil render harus dapat diputar, memiliki track audio valid, rasio/resolusi sesuai, caption tidak terpotong area aman, dan durasi sinkron.
- **Kompatibilitas awal:** Windows; dukungan Linux menjadi fase berikutnya. Versi Windows, spesifikasi CPU/RAM/GPU minimum ditentukan lewat pengujian implementasi pada mesin pengguna.
- **Batas sumber daya:** antre render lokal; tampilkan peringatan memori/disk jika batas terukur diketahui.
- **Portabilitas:** berkas proyek tetap terbaca ketika dipindah; metadata menyimpan path relatif bila aset berada di dalam proyek.
- **Akses lokal:** server web lokal hanya bind ke localhost pada MVP dan tidak terekspos ke jaringan tanpa opt-in.
- **Aksesibilitas:** kontrol dapat dioperasikan dengan keyboard; status proses/error tidak hanya memakai warna.

## 12. Kriteria penerimaan MVP

1. Pengguna dapat membuat proyek pada folder pilihannya dan mengunggah MP4 sampai 3 menit.
2. Sistem menampilkan metadata video dan menolak file yang tidak valid dengan pesan yang dapat dipahami.
3. Pengguna dapat menulis/menempelkan naskah, atau menghasilkan draft Google dari informasi produk; dapat memilih jumlah variasi dan target durasi custom sampai batas MVP.
4. Pengguna dapat mengedit draft, memilih suara dan gaya penyampaian, lalu menghasilkan dan memutar VO Google.
5. Whisper small memproses VO di lokal dan menghasilkan caption kata-per-kata dengan timing; audio tidak dikirim ke Whisper cloud.
6. Pengguna dapat mengoreksi teks caption tanpa input timing manual dan melihat highlight kata aktif di preview.
7. Pengguna dapat memilih salah satu dari empat preset awal, mengubah CTA, watermark, musik, level audio sumber, dan menyimpan preset kustom.
8. CTA default muncul pada 3–5 detik terakhir; musik otomatis mengecil saat VO berbicara.
9. Pengguna dapat memilih rasio 9:16/16:9 dan resolusi 1080p/720p yang sesuai; mode crop/fit terlihat pada preview.
10. Jika VO lebih panjang, pengguna memilih loop footage atau tahan frame terakhir; jika video lebih panjang, sistem memotongnya sampai VO selesai.
11. Preview dan Render adalah kontrol terpisah. Preview menampilkan komposisi yang sama dengan konfigurasi render.
12. Status tahap dan progres terlihat; pengguna dapat membatalkan proses atau mencoba ulang tahap yang gagal tanpa membuat ulang semua aset.
13. Setelah render sukses, MP4 final dan SRT tersedia di folder proyek dan dapat dibuka/diunduh.
14. Pengguna dapat mengubah, memindahkan, dan menghapus proyek; penghapusan meminta konfirmasi dan tidak menyentuh file sumber di luar folder proyek.
15. Setelah browser ditutup/dibuka ulang, daftar proyek dan status terakhir tetap tersedia.

## 13. Risiko dan mitigasi

| Risiko | Dampak | Mitigasi produk/teknis |
|---|---|---|
| Kualitas transkripsi nama produk kurang baik | Caption salah walau VO benar | Editor koreksi teks, tandai kata sulit, prompt/glosarium produk untuk koreksi; jangan ubah timing tanpa alignment |
| Timing Whisper tidak cukup akurat untuk highlight per kata | Highlight tampak terlambat/cepat | Gunakan word timestamps bila tersedia, uji Indonesian/English; fallback ke caption frasa dan tampilkan preview koreksi |
| Naskah custom tidak cocok durasi target | VO melewati batas atau video terlalu panjang | Perkiraan durasi teks sebelum TTS dan pemeriksaan durasi audio setelah TTS |
| Footage Flow singkat/berulang | Hasil terasa monoton | Pilihan loop/frame hold per proyek; preview sebelum render; kemudian dukung beberapa klip sebagai fase lanjutan |
| Cropping merusak komposisi | Produk/subjek terpotong | Preview crop dan pilihan fit/blur background, posisi fokus |
| Render berat untuk komputer lokal | Waktu lama atau gagal karena RAM | Worker antre satu job, preset 720p, cancel/retry, tampilkan tahap, ukur performa pada mesin target |
| Instalasi model Whisper besar | Setup sulit dan butuh ruang | Beri tahu ukuran/ruang, unduh saat diminta, tampilkan progres; model dipakai ulang |
| Google API, model TTS, suara, atau kuota berubah | Pembuatan script/VO gagal | Provider adapter, tes koneksi, pesan error, dokumentasikan model/versi konfigurasi |
| Perubahan lisensi Remotion | Perubahan biaya/ketentuan saat produk berkembang | Tinjau syarat saat rilis dan saat pindah ke server/tim; pisahkan renderer agar penggantian engine tetap mungkin |
| Referensi aset rusak setelah folder dipindah | Proyek tidak dapat dibuka/render | Path relatif untuk berkas di proyek, operasi move aman, validasi aset saat membuka proyek |

## 14. Tahapan rilis

### Fase 0 — Baseline dan technical spike

- Mulai repo aplikasi baru; tidak perlu checkout atau mengubah Affiliate Video Maker maupun Bang Story.
- Selaraskan PRD, ADR, tech stack, arsitektur dan aturan frontend.
- Validasi Remotion Player dan satu render lokal dalam aplikasi React.
- Uji faster-whisper Small pada Windows serta akses Google TTS pada akun pengguna.
- Kunci versi awal runtime, credential handling, codec output, dan kebutuhan perangkat berdasarkan hasil percobaan.
- Tinjau syarat lisensi Remotion sebelum packaging atau deployment.


### Fase 1 — Alur end-to-end MVP

- Proyek/folder, upload, naskah manual/paste, TTS Google, Whisper small lokal, caption, empat preset, preview, render 9:16/16:9, MP4 + SRT.
- Progress tahap, batal, retry, persistensi job dan file.
- Kumpulkan waktu proses serta kegagalan pada komputer pengguna.

### Fase 2 — Produktivitas dan polish

- Generator naskah AI yang bisa diatur variasi/durasi.
- Library musik lokal, CTA preset, kontrol watermark lebih lengkap, save/load preset.
- Riwayat versi render dan perbaikan workflow berdasarkan penggunaan.

### Fase 3 — Installer Windows

- Pilih Electron atau Tauri berdasarkan ukuran installer, keandalan worker sidecar, auto-update, serta kemudahan instalasi Python/Whisper/FFmpeg/Node.
- Sediakan jalur update aplikasi dan model; jangan paksa unduh ulang aset proyek.

### Fase 4 — Server/Linux

- Worker render/transkripsi server, autentikasi, antrean persisten, penyimpanan objek, kebijakan retensi, observability, serta perhitungan biaya dan lisensi.

## 15. Asumsi yang dicatat

- Aplikasi ini dibuat sebagai proyek baru; Affiliate Video Maker dan Bang Story hanya menjadi referensi, bukan basis source code.
- Aplikasi hanya untuk satu pengguna pada fase awal.
- Satu MP4 sumber per proyek, maksimal 3 menit.
- Google digunakan untuk TTS dan boleh digunakan untuk draft naskah; pengguna juga dapat menempelkan naskah eksternal.
- Whisper small lokal, Indonesian dan English.
- Caption word-by-word dengan timing otomatis, highlight kata aktif; pengguna mengoreksi teks saja, bukan timing.
- Empat preset awal: Clean Bold, Karaoke Highlight, Neon Promo, Minimal Product.
- Proyek/browser lokal Windows dahulu; Linux setelah MVP dan server nanti.
- CTA, watermark, musik, audio MP4, rasio, resolusi, dan loop/frame hold dapat disetel per proyek.
- Pilihan output 9:16 1080×1920 atau 720×1280; 16:9 1920×1080 atau 1280×720.
- Hasil video dapat dipakai dalam konteks affiliate; musik dan aset branding harus berasal dari sumber yang pengguna berhak gunakan.

## 16. Keputusan implementasi yang masih terbuka

Keputusan produk dan batas proyek sudah ditetapkan. Hal berikut perlu diverifikasi pada technical spike atau saat implementasi:

- API/model Google yang tersedia untuk draft naskah dan TTS; daftar suara serta parameter gaya yang didukung akun pengguna.
- Versi Python, Node, Remotion, FFmpeg, dan Chromium yang stabil pada Windows target.
- Kinerja faster-whisper Small pada CPU komputer pengguna dan apakah akselerasi GPU perlu ditambahkan sebagai opsi.
- Batas ukuran file, bitrate/CRF, waktu render, dan ruang disk yang realistis.
- Cara penyimpanan credential lokal yang sesuai untuk Windows serta format backup proyek.
- Perilaku pemulihan job dan strategi queue/storage saat kelak dipindah ke server Linux.
- Pilihan Electron atau alternatif packaging setelah alur browser MVP stabil.


---

**Dokumentasi rujukan:** [Repo Affiliate Video Maker — referensi analisis, bukan basis kode](https://github.com/falconafk31/affiliate-video-maker) · [Repo Remotion](https://github.com/remotion-dev/remotion) · [Remotion Captions](https://www.remotion.dev/docs/captions) · [Remotion Player](https://www.remotion.dev/docs/player) · [Remotion SSR](https://www.remotion.dev/docs/ssr/) · [Remotion Terms](https://www.remotion.dev/docs/terms)

Dokumen proyek: [ADR-001](ADR-001-architecture-decisions.md) · [Tech stack](TECH-STACK-Affiliate-Video-Studio.md) · [Arsitektur](ARCHITECTURE.md) · [Rencana implementasi](IMPLEMENTATION-PLAN.md)
