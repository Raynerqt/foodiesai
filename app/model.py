from __future__ import annotations

import gc
import json
from pathlib import Path
from typing import Any

import torch
import torch.nn as nn
from PIL import Image, ImageOps
from torchvision import models, transforms

BASE_DIR = Path(__file__).resolve().parent.parent
META_PATH = BASE_DIR / "model_meta_v2.json"
NON_FOOD_CLASS = "bukan_makanan"


def load_class_names(meta_path: Path = META_PATH) -> list[str]:
    """Muat daftar class_names dari model_meta_v2.json secara dinamis."""
    if not meta_path.exists():
        raise FileNotFoundError(f"File metadata kelas tidak ditemukan: {meta_path}")
    with meta_path.open("r", encoding="utf-8") as f:
        meta = json.load(f)
    class_names = meta.get("class_names")
    if not isinstance(class_names, list) or not class_names:
        raise ValueError(f"Field 'class_names' tidak valid di {meta_path}")
    return [str(name) for name in class_names]


CLASS_NAMES: list[str] = load_class_names()

# Preprocessing standar torchvision EfficientNet-B0 (ImageNet normalization)
EVAL_TRANSFORMS = transforms.Compose(
    [
        transforms.Resize(256),
        transforms.CenterCrop(224),
        transforms.ToTensor(),
        transforms.Normalize(
            mean=[0.485, 0.456, 0.406],
            std=[0.229, 0.224, 0.225],
        ),
    ]
)


def _extract_state_dict(checkpoint: Any) -> dict[str, torch.Tensor]:
    """Ekstrak state_dict dari berbagai format simpanan PyTorch."""
    if isinstance(checkpoint, dict):
        for key in ("model_state_dict", "state_dict", "model"):
            if key in checkpoint and isinstance(checkpoint[key], dict):
                return checkpoint[key]
        return checkpoint
    if isinstance(checkpoint, nn.Module):
        return checkpoint.state_dict()
    raise ValueError(f"Format checkpoint tidak dikenali: {type(checkpoint)}")


def infer_num_classes(state_dict: dict[str, torch.Tensor]) -> int:
    """Deteksi jumlah kelas output langsung dari layer classifier checkpoint."""
    weight = state_dict.get("classifier.1.weight")
    if weight is not None and weight.ndim == 2:
        return int(weight.shape[0])
    return len(CLASS_NAMES)


def build_efficientnet_b0(num_classes: int) -> nn.Module:
    """Bangun arsitektur torchvision EfficientNet-B0 sesuai jumlah kelas checkpoint."""
    model = models.efficientnet_b0(weights=None)
    in_features = model.classifier[1].in_features
    model.classifier[1] = nn.Linear(in_features, num_classes)
    return model


class FoodClassifier:
    """Wrapper inferensi EfficientNet-B0 untuk klasifikasi makanan Indonesia."""

    def __init__(
        self,
        weights_dir: Path,
        default_model: str = "efficientnet_b0_v3_best.pth",
        meta_path: Path = META_PATH,
    ) -> None:
        self.weights_dir = weights_dir
        self.default_model = default_model
        self.class_names = load_class_names(meta_path)
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self._models: dict[str, tuple[nn.Module, list[str]]] = {}

    def available_models(self) -> list[str]:
        """Daftar file .pth yang tersedia di folder project (prioritaskan v3, lalu v2)."""
        files = [
            p.name
            for p in self.weights_dir.glob("*.pth")
            if p.is_file() and "rwightman" not in p.name
        ]
        return sorted(
            files,
            key=lambda name: (0 if "_v3_" in name else (1 if "_v2_" in name else 2), name),
        )

    def get_model(self, model_name: str | None = None) -> tuple[str, nn.Module, list[str]]:
        """Load dan cache model EfficientNet-B0 beserta daftar kelas yang sesuai."""
        target_name = model_name or self.default_model
        if target_name not in self._models:
            available = self.available_models()
            if target_name not in available:
                raise FileNotFoundError(
                    f"Model '{target_name}' tidak ditemukan. Tersedia: {available}"
                )

            weight_path = self.weights_dir / target_name
            checkpoint = torch.load(weight_path, map_location=self.device, weights_only=True)
            state_dict = _extract_state_dict(checkpoint)
            num_classes = infer_num_classes(state_dict)

            if num_classes > len(self.class_names):
                raise ValueError(
                    f"Checkpoint '{target_name}' punya {num_classes} kelas, "
                    f"melebihi daftar di model_meta_v2.json ({len(self.class_names)})."
                )

            # Simpan 1 model aktif di RAM agar hemat memori saat deploy di server 512 MB (misal Render Free)
            if self._models:
                self._models.clear()
                gc.collect()

            model = build_efficientnet_b0(num_classes=num_classes)
            model.load_state_dict(state_dict, strict=True)
            model.to(self.device)
            model.eval()
            self._models[target_name] = (model, self.class_names[:num_classes])

        model, active_classes = self._models[target_name]
        return target_name, model, active_classes

    def predict(
        self,
        image: Image.Image,
        top_k: int = 3,
        model_name: str | None = None,
    ) -> dict[str, Any]:
        """Jalankan inferensi pada gambar PIL dan kembalikan Top-K prediksi."""
        used_model, model, active_classes = self.get_model(model_name)

        # Perbaiki orientasi EXIF (penting untuk foto HP) & pastikan mode RGB
        rgb_image = ImageOps.exif_transpose(image).convert("RGB")
        tensor = EVAL_TRANSFORMS(rgb_image).unsqueeze(0).to(self.device)

        with torch.inference_mode():
            logits = model(tensor)
            probs = torch.softmax(logits, dim=1).squeeze(0)

        k = max(1, min(top_k, len(active_classes)))
        top_probs, top_indices = torch.topk(probs, k=k)

        predictions = [
            {
                "class_id": active_classes[idx],
                "class_index": int(idx),
                "confidence": round(float(prob), 6),
                "confidence_percent": round(float(prob) * 100.0, 2),
            }
            for prob, idx in zip(top_probs.tolist(), top_indices.tolist())
        ]

        return {
            "model_used": used_model,
            "device": str(self.device),
            "num_classes": len(active_classes),
            "top_prediction": predictions[0],
            "top_k": predictions,
        }
