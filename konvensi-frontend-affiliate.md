# Aturan desain frontend — workflow video affiliate

Dokumen ini menetapkan aturan tampilan dan interaksi untuk aplikasi affiliate baru. Gunakan bersama [PRD](PRD-Affiliate-Video-Workflow.md), [tech stack](TECH-STACK-Affiliate-Video-Studio.md), dan [arsitektur](ARCHITECTURE.md).

Dokumen ini mengatur pengalaman untuk video sumber dari Google Flow. Bang Story hanya menjadi referensi visual dan workflow; implementasikan ulang token dan komponen yang dibutuhkan di aplikasi baru, tanpa mengimpor kode Bang Story.

## 1. Tujuan pengalaman

Pengguna memulai dari MP4 yang sudah tersedia, menyiapkan naskah promosi, menghasilkan VO dan caption, mengatur komposisi video, lalu merender hasil akhir. Antarmuka mengikuti prinsip visual Bang Story: berurutan, tenang, mudah dipahami, dan menyimpan pekerjaan otomatis.

Prinsip:

1. Satu tahap utama pada satu waktu. Pengguna selalu tahu di mana mereka berada dan apa langkah selanjutnya.
2. Tinjau sebelum menghasilkan atau merender. Naskah dapat diperiksa sebelum TTS; komposisi dapat dipreview sebelum render final.
3. Jangan menyembunyikan pekerjaan latar. Status, progres, dan error harus menjelaskan apa yang sedang berlangsung.
4. Preview adalah representasi hasil. Aturan komposisi, caption, overlay, dan audio yang terlihat di preview harus sama dengan yang dipakai saat render.
5. Pertahankan sumber. MP4 sumber dan aset asli tidak ditimpa ketika proyek diedit atau dirender ulang.
6. Minimalkan pengulangan. Mengubah preset visual tidak meminta pengguna membuat ulang VO atau Whisper.

## 2. Workflow dan navigasi

Gunakan empat langkah proyek, dengan ekspor sebagai aksi di editor:

    1 Video → 2 Naskah → 3 VO & Caption → 4 Editor → Render

### 1 Video

- Ganti langkah Ide atau Storyboard dengan halaman input video.
- Sediakan area drag-and-drop dan tombol pilih file.
- Setelah file dipilih, tampilkan nama, ukuran, durasi, dimensi, rasio, dan status audio sumber.
- Tampilkan batas durasi MVP 3 menit dan error validasi di dekat file.
- Tampilkan folder proyek yang digunakan dan akses untuk mengubah lokasi.
- Jangan mendorong pengguna mengunggah video ke layanan AI. Video tetap lokal.
- Metadata dan lokasi output ditampilkan dalam ringkasan kecil; jangan memenuhi halaman dengan spesifikasi teknis.

### 2 Naskah

- Sediakan tiga cara menyiapkan naskah: Tulis sendiri, Tempel naskah, dan Buat draft dengan Google.
- Minta data produk dengan field ringkas: nama, deskripsi, manfaat, target pembeli, harga/promo opsional.
- Tampilkan variasi draft sebagai kartu yang dapat dipilih dan diedit.
- Sediakan pilihan jumlah variasi dan target durasi. Durasi dapat dipilih dalam detik/menit, termasuk custom, maksimal 3 menit pada MVP.
- Tampilkan estimasi durasi naskah sebagai panduan; durasi sesungguhnya ditampilkan setelah VO dibuat.
- Beri pengingat singkat bahwa klaim produk, harga, dan promo perlu diperiksa pengguna sebelum digunakan.
- Mengedit satu variasi tidak mengubah variasi lainnya.

### 3 VO & Caption

- Kelompokkan pilihan suara Google, bahasa, dan gaya penyampaian di satu area.
- Sediakan kontrol putar untuk contoh suara bila tersedia, lalu pemutar VO setelah audio dihasilkan.
- Tombol utama harus menyatakan tindakan yang dilakukan, misalnya Buat voiceover atau Buat caption.
- Tampilkan Whisper small sebagai pemrosesan lokal; jelaskan jika model perlu diunduh pertama kali dan tampilkan progres unduh.
- Caption memakai timing otomatis dari VO. Teks dapat dikoreksi, tetapi jangan menampilkan kontrol edit timing manual pada MVP.
- Tampilkan contoh caption kata-per-kata dengan kata aktif disorot.
- Jika transkripsi belum ada, gagal, atau perlu koreksi, tampilkan status di panel caption dan cara melanjutkan.
- SRT tersedia setelah render final sukses; jangan tampilkan tombol unduh SRT seolah-olah sudah jadi sebelumnya.
- Mengubah gaya suara atau naskah menandai VO/caption sebagai perlu dibuat ulang. Mengubah gaya caption saja tidak memicu ulang TTS atau Whisper.

### 4 Editor

Gunakan pola editor Bang Story: preview utama di tengah, inspector di kanan, timeline di bawah, dengan panel navigasi editor di sisi kiri bila ruang jendela mencukupi.

Inspector affiliate menyediakan kelompok pengaturan berikut:

- Video: rasio, resolusi, fit/crop, posisi fokus, dan cara menyesuaikan footage yang lebih pendek dari VO.
- Caption: preset, font, ukuran, warna, outline, posisi, dan highlight kata aktif. Timing tetap otomatis.
- CTA: teks custom atau preset, gaya, posisi, dan durasi. Default tampil pada 3–5 detik terakhir.
- Watermark: logo gambar atau teks, toggle, posisi, ukuran, opacity, dan rentang tampil.
- Audio: VO, audio sumber MP4, musik latar, volume, dan ducking musik otomatis selama VO.
- Preset: simpan, pilih, dan salin preset kustom.

Preset awal yang tersedia:

- Clean Bold
- Karaoke Highlight
- Neon Promo
- Minimal Product

Tampilkan preset sebagai grid thumbnail persegi 1:1 seperti pemilih gaya visual Bang Story. Thumbnail memperlihatkan contoh hasil aktual berupa caption/overlay di atas footage produk; jangan gunakan nama preset saja sebagai pengganti preview visual. Preset terpilih memakai status visual yang konsisten dengan konvensi UI, bukan centang dekoratif yang berlebihan.

Timeline MVP menampilkan trek Video, VO, Caption, Musik, dan Overlay untuk membantu navigasi waktu dan preview. Karena timing caption diatur otomatis, jangan membuat caption tampak dapat diseret atau diubah timing-nya. Pengeditan teks caption berada di panel Caption. Overlay dan rentang CTA dapat diatur sesuai kebutuhan desain.

### Render

- Sediakan aksi Preview dan Render video secara terpisah.
- Render memulai hanya setelah pengguna menekan tombol Render.
- Tampilkan ringkasan output sebelum render: rasio, resolusi, durasi, preset, VO, dan caption.
- Saat render berlangsung, tampilkan tahap dan progres serta aksi batal/coba lagi bila sesuai status job.
- Setelah render sukses, tampilkan pemutar hasil, nama/path file, MP4, dan Unduh SRT.
- Setelah render gagal, pertahankan pengaturan dan aset yang valid; jelaskan tahap gagal serta tombol coba ulang.
- Render ulang memakai VO, caption, dan aset yang sudah ada jika perubahan hanya menyentuh tampilan.

## 3. Arah visual

Ikuti token dan font yang sudah dipakai Bang Story, kecuali ada keputusan desain baru yang terdokumentasi:

- Latar utama paper #faf7f2; kartu surface #ffffff; panel input sand #f3efe8.
- Teks utama ink #1f1d1a; teks sekunder ink-2 #57524a; teks pendukung muted #6b665e.
- Accent utama brick #c93a1b; warna sorotan/aktif sun #ffc93c dan sun-soft #fff1c7.
- Gunakan Plus Jakarta Sans untuk isi, Bricolage Grotesque untuk judul, JetBrains Mono untuk waktu, durasi, dan angka teknis.
- Pertahankan garis krem, border yang terasa seperti tinta, dan shadow-ink untuk aksi/kartu yang memang perlu ditekankan.
- Gunakan warna status ok, info, warn, dan bad dari token bersama; status tidak boleh dibedakan dengan warna saja.
- Gunakan radius dan jarak yang konsisten dengan komponen Bang Story; hindari panel bertumpuk tanpa kebutuhan.

Jangan menggunakan ulang mockup ungu gelap Affiliate Studio yang terdahulu sebagai sumber token. Bangun design token dan komponen baru di aplikasi ini dengan melihat Bang Story sebagai referensi visual; jangan mengimpor source code-nya.

## 4. Komponen dan interaksi

- Sediakan komponen milik Affiliate Video Studio untuk Button, IconButton, Chip, Segmented, Badge, Switch, Field, Progress, Spinner, Modal, Menu, dan confirm dialog; nama dan perilakunya boleh mengikuti pola Bang Story.
- Gunakan komponen Select/Popover; jangan memakai elemen select bawaan browser.
- Gunakan grid thumbnail 1:1 untuk preset visual.
- Pertahankan pilihan aktif dengan pola selection Bang Story (bg-sun-soft/border accent) dan hanya satu gaya selected yang jelas.
- Simpan otomatis setelah perubahan yang aman, dengan indikator status tersimpan. Jangan meminta tombol Simpan untuk setiap edit kecil.
- Gunakan konfirmasi untuk tindakan yang menghapus proyek atau aset secara permanen.
- Toast untuk konfirmasi singkat; error yang membutuhkan tindakan harus tetap terlihat di panel yang relevan.
- Tombol utama dalam satu panel hanya satu; tindakan sekunder menggunakan varian secondary/quiet.
- Semua kontrol ikon memiliki label aksesibel, tooltip bila artinya tidak jelas, dan target klik yang nyaman.
- Jangan membuat animasi dekoratif terus berjalan. Animasi hanya membantu memahami progres, transisi, atau kata yang sedang dibaca.

## 5. Status dan progres

Status job memakai label Bahasa Indonesia yang konsisten:

    Menunggu → Memvalidasi video → Menyiapkan naskah → Membuat VO → Membuat caption lokal → Siap dipreview → Merender → Selesai

Tambahkan status Gagal dan Dibatalkan untuk jalur berhenti. Tampilan status harus menunjukkan:

- tahap saat ini;
- progres tahap atau indikator indeterminate bila persentase belum tersedia;
- pesan yang bisa dipahami;
- apakah pengguna masih dapat mengedit halaman;
- aksi berikutnya: lanjut, coba lagi, batal, atau buka hasil.

Jangan menampilkan persentase palsu. Jika integrasi hanya mengetahui status tahap, tampilkan tahapan dan spinner alih-alih angka estimasi yang tidak didukung.

## 6. Aturan audio dan sinkronisasi yang terlihat di UI

- VO adalah trek narasi utama.
- Audio sumber MP4 memiliki toggle on/off dan kontrol volume yang tampak dekat satu sama lain.
- Musik dapat dimatikan atau dipilih dari koleksi/unggahan; volume musik otomatis turun saat VO berbicara.
- Jika VO lebih panjang dari footage, pengguna memilih Ulangi video atau Tahan frame terakhir.
- Jika video lebih panjang dari VO, video dipotong agar berakhir bersama VO.
- Preview memperlihatkan batas durasi hasil dan tidak boleh menyatakan audio sinkron sebelum VO/caption valid.
- Jika preview dibuka pada rasio berbeda dari sumber, tampilkan hasil fit/crop secara nyata. Sediakan cara mengubah mode crop dan posisi fokus.

## 7. Penamaan dan bahasa antarmuka

- Teks UI memakai Bahasa Indonesia yang santai, jelas, dan menyapa dengan kamu, mengikuti konvensi Bang Story.
- Gunakan istilah secara konsisten: video, naskah, voiceover/VO, caption, preset, preview, render, MP4, SRT.
- Label tombol berupa aksi, misalnya Pilih video, Buat draft, Buat voiceover, Preview final, Render video.
- Pesan error menyebut apa yang gagal dan cara melanjutkan. Contoh: Video lebih dari 3 menit. Pilih video yang lebih pendek.
- Angka durasi di UI mengikuti format lokal dan satuan ringkas sesuai konvensi (dtk, menit).
- Jangan menampilkan nama API, jalur file internal, atau detail stack di alur pengguna kecuali dibutuhkan untuk mengatasi masalah.

## 8. Layout dan adaptasi jendela

- Targetkan jendela desktop Windows; tetapkan ukuran minimum aplikasi saat implementasi dan pastikan editor tetap nyaman pada ukuran tersebut.
- Pertahankan pembagian kolom dan min-w-0/minmax(0,1fr) pada area fleksibel agar teks panjang dan panel tidak mendorong konten keluar layar.
- Editor timeline, preview, dan inspector harus tetap terlihat bersama pada resolusi desktop yang didukung; bila tinggi jendela terbatas, inspector dapat digulir tanpa menghilangkan preview.
- Pada jendela lebih sempit, inspector dapat menjadi drawer/panel tab; jangan memampatkan timeline hingga kontrol tidak bisa digunakan.
- Area upload dan pemilihan preset harus menjadi grid responsif tanpa memotong thumbnail.
- Hindari horizontal scroll seluruh halaman; area timeline boleh memiliki scroll horizontal tersendiri.

## 9. Privasi dan batasan produk

- Tandai proses Whisper sebagai lokal.
- Beri tahu sebelum teks produk/naskah dikirim ke Google untuk draft atau TTS.
- Jangan mengirim MP4, audio sumber, audio VO, watermark, atau musik ke layanan AI kecuali pengguna menyetujui perubahan alur.
- Jangan menampilkan aksi upload/publish ke TikTok atau marketplace pada MVP.
- Jangan membuat tampilan seolah-olah Google Flow terhubung otomatis; MP4 Flow dipilih pengguna melalui file picker.

## 10. Prinsip preview dan ekspor

- Aturan komposisi disimpan di modul bersama milik Affiliate Video Studio agar preview dan renderer menggunakannya.
- Preview Player dan exporter membaca preset, timing, warna, posisi, fit/crop, volume, dan overlay dari struktur data yang sama.
- Perubahan satu nilai harus langsung tercermin di preview, tanpa menunggu render penuh.
- Gunakan render final untuk memastikan kualitas encoding; jangan menggunakan preview sebagai bukti bahwa MP4 final sudah tersedia.
- Simpan parameter render bersama versi hasil agar proyek bisa dibuka kembali dan dirender ulang secara konsisten.

## 11. Checklist review frontend

Sebelum menyatakan halaman siap:

- [ ] Pengguna dapat mengenali tahap aktif dan aksi berikutnya.
- [ ] Tidak ada langkah storyboard/generasi visual AI dalam workflow affiliate.
- [ ] Semua input dan pilihan aktif memakai komponen serta design token Affiliate Video Studio yang terinspirasi dari Bang Story.
- [ ] Preset terlihat lewat thumbnail yang menggambarkan hasil.
- [ ] Status VO, caption Whisper, preview, dan render tidak rancu satu sama lain.
- [ ] Caption kata aktif terlihat dan timing tidak menawarkan drag/edit manual.
- [ ] Kontrol audio sumber dan musik tidak membuat VO tertutup.
- [ ] Preview sesuai komposisi yang akan diekspor.
- [ ] Output MP4 dan SRT ditampilkan setelah render berhasil.
- [ ] Layout tidak overflow pada ukuran jendela target.
- [ ] Error, progress, cancel, dan retry punya state visual yang jelas.
- [ ] Aset sumber tetap utuh saat proyek diedit, dipindah, atau dirender ulang.

## Referensi proyek

- [PRD Affiliate Video Studio](PRD-Affiliate-Video-Workflow.md)
- [Tech stack](TECH-STACK-Affiliate-Video-Studio.md)
- [Arsitektur](ARCHITECTURE.md)
- [Mockup HTML](frontend%20reff/affiliate-video-bang-story-mockup.html)
