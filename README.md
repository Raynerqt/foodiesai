# DapurVision — Pengenal Makanan & Resep Nusantara

Aplikasi web Deep Learning berbasis **PyTorch (`EfficientNet-B0`)** dan **FastAPI** untuk mengenali 31 jenis makanan khas Indonesia (ditambah kelas filter `bukan_makanan`) dari foto serta menampilkan resep lengkapnya.

## Struktur Project

```text
├── efficientnet_b0_v3_best.pth  # Checkpoint model terbaik v3
├── efficientnet_b0_v3_final.pth # Checkpoint model akhir v3
├── model_meta_v2.json           # Daftar 32 kelas output model (0..31)
├── vercel.json                  # Konfigurasi deploy static Vercel (output: public/)
├── public/                      # Versi static Vercel (ONNX Web + 36 resep)
├── scripts/export_onnx.py       # Export .pth -> .onnx ke public/models/
├── requirements.txt             # Dependensi Python (untuk server lokal FastAPI)
├── Dockerfile                   # Alternatif container backend FastAPI
├── app/                         # Backend FastAPI lokal
└── static/                      # Frontend versi FastAPI lokal
```

## Cara Menjalankan (Lokal)

1. Aktifkan virtual environment:
   ```powershell
   .\.venv\Scripts\Activate.ps1
   ```
2. Install dependensi (jika belum):
   ```powershell
   pip install -r requirements.txt
   ```
3. Jalankan server FastAPI:
   ```powershell
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```
4. Buka browser dan kunjungi `http://127.0.0.1:8000` (atau `http://127.0.0.1:8000/docs` untuk Swagger UI).

## Cara Deploy ke Vercel (Gratis, 100% Static ONNX Web)

1. Commit & push repo ini ke GitHub (`origin main`).
2. Buka https://vercel.com/new $\rightarrow$ import repository `foodiesai`.
3. `vercel.json` otomatis mengarahkan Vercel ke folder `public/` (`framework: null`, `buildCommand: null`), klik **Deploy**.

*(Alternatif Docker backend tersedia di `Dockerfile` untuk Render/Railway.)*

## Endpoint API

- `GET /api/health` — Cek status server, device (`CPU`/`CUDA`), dan daftar checkpoint `.pth`
- `GET /api/recipes` — Daftar seluruh 36 resep makanan
- `GET /api/recipes/{class_id}` — Detail resep berdasarkan ID kelas
- `POST /api/predict` — Unggah gambar (`file`), dapatkan Top-3 prediksi & resep lengkap
