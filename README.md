# Affiliate Video Studio

Dokumentasi dan mockup untuk aplikasi pribadi yang mengubah MP4 dari Google Flow menjadi video affiliate dengan voiceover, caption, preset visual, dan hasil render Remotion.

## Status

M0 (fondasi & technical spike) dan M1 (proyek & video) selesai. Frontend React + Remotion ada di `frontend/`, backend FastAPI + SQLite di `backend/`. Bang Story hanya menjadi referensi desain dan alur kerja; repo Affiliate Video Maker bukan basis kode. Progres rinci ada di [PROGRESS.md](PROGRESS.md).

## Menjalankan aplikasi (Windows)

Backend:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8420 --reload
```

Frontend (terminal kedua):

```powershell
cd frontend
npm run dev
```

Buka `http://localhost:5173`. Jika port 5173 sedang dipakai aplikasi lain:

```powershell
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
```

Backend hanya mendengarkan di `127.0.0.1`. Proyek disimpan di `D:\AffiliateProjects` (bisa diubah di Pengaturan), database dan log lokal di `backend\data\`.

## Build dan uji

```powershell
cd frontend
npm run build

cd ..\backend
.\.venv\Scripts\python.exe -m pytest tests -q
```

Uji browser opsional (backend 8420 + frontend 5180 harus berjalan):

```powershell
cd frontend
node scripts\e2e-m1.mjs
node scripts\e2e-m2.mjs
node scripts\e2e-m3.mjs
node scripts\e2e-m4.mjs
node scripts\e2e-m5.mjs
node scripts\e2e-m6.mjs
node scripts\e2e-m7.mjs
```

API key Gemini/Google Cloud diisi dari halaman Pengaturan dan disimpan di keyring Windows (fallback file privat `backend\data\secrets.json`); key tidak pernah dikirim ke frontend, log, atau folder proyek.

## Mulai dari sini

1. Baca [PRD](PRD-Affiliate-Video-Workflow.md) untuk kebutuhan dan batas MVP.
2. Baca [Keputusan arsitektur](ADR-001-architecture-decisions.md) untuk keputusan yang sudah disepakati.
3. Baca [Tech stack](TECH-STACK-Affiliate-Video-Studio.md) dan [arsitektur sistem](ARCHITECTURE.md) sebelum membuat source code.
4. Gunakan [aturan frontend](konvensi-frontend-affiliate.md) saat membuat halaman dan editor.
5. Ikuti [rencana implementasi](IMPLEMENTATION-PLAN.md) untuk mengerjakan MVP bertahap.
6. Buka [mockup HTML](frontend%20reff/affiliate-video-bang-story-mockup.html) untuk melihat gambaran UI.

## Dokumen

| Dokumen | Kegunaan |
|---|---|
| [PRD](PRD-Affiliate-Video-Workflow.md) | Sasaran, alur pengguna, kebutuhan, dan kriteria penerimaan |
| [ADR-001](ADR-001-architecture-decisions.md) | Batas proyek dan keputusan arsitektur utama |
| [Tech stack](TECH-STACK-Affiliate-Video-Studio.md) | Teknologi yang disarankan dan alasan pemilihannya |
| [Arsitektur](ARCHITECTURE.md) | Komponen, data, tahap proses, job, dan penyimpanan |
| [Aturan frontend](konvensi-frontend-affiliate.md) | Pola UI, layout, interaksi, dan status proses |
| [Rencana implementasi](IMPLEMENTATION-PLAN.md) | Urutan pengerjaan dan definisi selesai setiap fase |
| [Mockup HTML](frontend%20reff/affiliate-video-bang-story-mockup.html) | Referensi visual untuk alur aplikasi |

## Alur produk

Video MP4 → naskah → Google TTS → Whisper Small lokal → caption bertiming → editor/preset Remotion → render MP4 → SRT tersedia setelah render berhasil.

MVP ditujukan untuk satu pengguna di Windows melalui browser lokal. Installer desktop dan dukungan Linux/server dipertimbangkan setelah alur lokal terbukti.

## Catatan pengembangan

- Dependensi Python: `backend\requirements.txt` (Python 3.12, `av==16.1.0` wajib untuk faster-whisper 1.2.1).
- Dependensi Node: `frontend\package.json` (Remotion 4.0.549).
- Render uji: `frontend/out/spike.mp4`; spike Whisper: `backend/scripts/spike_whisper.py`.
- Model Whisper dan Chromium Remotion diunduh otomatis pada pemakaian pertama.
- Jangan menaruh API key di `project.json`, folder proyek, atau log.
