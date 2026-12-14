# Aturan kerja — Affiliate Video Studio

## Git

- Jangan pernah menjalankan `git commit` atau `git push` tanpa perintah eksplisit dari pengguna.
- Mengedit file, menjalankan tes/build, atau menyiapkan perubahan **bukan** izin untuk commit.
- `git add` untuk pemeriksaan boleh dilakukan, tetapi commit dan push tetap menunggu perintah.
- Sebelum commit yang diperintahkan: periksa `git status`, pastikan tidak ada secret (API key, `.env`, `backend/data/`) atau artefak besar yang ikut terunggah.
- Jangan force-push dan jangan mengubah history tanpa perintah eksplisit.

## Umum

- UI memakai Bahasa Indonesia santai ("kamu") mengikuti `konvensi-frontend-affiliate.md`.
- Progres implementasi dicatat di `PROGRESS.md` setiap milestone selesai.
- API key, video, audio, dan caption pengguna bersifat lokal — jangan pernah masuk ke Git.
