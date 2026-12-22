# DapurVision — Pengenal Makanan & Resep Nusantara

Aplikasi web Deep Learning berbasis **PyTorch (`EfficientNet-B0`)** dan **FastAPI** untuk mengenali 31 jenis makanan khas Indonesia (ditambah kelas filter `bukan_makanan`) dari foto serta menampilkan resep lengkapnya.

## Struktur Project

```text
├── efficientnet_b0_v3_best.pth  # Checkpoint model terbaik (default)
├── efficientnet_b0_v3_final.pth # Checkpoint model akhir
├── model_meta_v2.json           # Daftar 32 kelas output model (0..31)
├── requirements.txt             # Daftar dependensi Python
├── Dockerfile                   # Konfigurasi container (Hugging Face Spaces / Railway / Cloud Run)
├── app/
│   ├── main.py                  # Server FastAPI & endpoint REST API
│   ├── model.py                 # Loader EfficientNet-B0 & inferensi PyTorch
│   └── data/
│       └── recipes.json         # Database 36 resep makanan
└── static/
    ├── index.html               # Halaman utama web
    ├── styles.css               # Styling UI
    └── app.js                   # Logika upload, prediksi, & katalog resep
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

## Cara Deploy (Untuk Demo Kelompok)

Project ini dilengkapi `Dockerfile` (PyTorch CPU-only, 1 worker, hemat RAM ~312 MB):

- **Render.com (Gratis, Tanpa Kartu Kredit — 512 MB RAM):**
  1. Push repo ini ke GitHub.
  2. Buka https://dashboard.render.com $\rightarrow$ **New +** $\rightarrow$ **Web Service** $\rightarrow$ pilih repo GitHub.
  3. Pilih **Runtime: Docker**, pilih plan **Free**, lalu klik **Create Web Service**.
- **Railway (Trial Credit Gratis \$5, Tanpa Kartu Kredit):**
  - Hubungkan repo GitHub project ini; `Dockerfile` otomatis membaca variabel `$PORT` dari platform.

## Endpoint API

- `GET /api/health` — Cek status server, device (`CPU`/`CUDA`), dan daftar checkpoint `.pth`
- `GET /api/recipes` — Daftar seluruh 36 resep makanan
- `GET /api/recipes/{class_id}` — Detail resep berdasarkan ID kelas
- `POST /api/predict` — Unggah gambar (`file`), dapatkan Top-3 prediksi & resep lengkap
