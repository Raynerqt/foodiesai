"""Export PyTorch EfficientNet-B0 checkpoints (.pth) ke format ONNX tunggal untuk Vercel / Browser."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.model import (
    CLASS_NAMES,
    META_PATH,
    _extract_state_dict,
    build_efficientnet_b0,
    infer_num_classes,
)

OUT_DIR = BASE_DIR / "public" / "models"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def export_checkpoint(pth_name: str, onnx_name: str) -> None:
    pth_path = BASE_DIR / pth_name
    onnx_path = OUT_DIR / onnx_name

    checkpoint = torch.load(pth_path, map_location="cpu", weights_only=True)
    state_dict = _extract_state_dict(checkpoint)
    num_classes = infer_num_classes(state_dict)

    if num_classes > len(CLASS_NAMES):
        raise ValueError(
            f"Checkpoint '{pth_name}' punya {num_classes} kelas, melebihi {len(CLASS_NAMES)} di model_meta_v2.json"
        )

    active_classes = CLASS_NAMES[:num_classes]
    model = build_efficientnet_b0(num_classes=num_classes)
    model.load_state_dict(state_dict, strict=True)
    model.eval()

    dummy_input = torch.randn(1, 3, 224, 224, dtype=torch.float32)

    export_kwargs = dict(
        export_params=True,
        opset_version=17,
        do_constant_folding=True,
        input_names=["input"],
        output_names=["logits"],
        dynamic_axes={"input": {0: "batch_size"}, "logits": {0: "batch_size"}},
    )
    try:
        torch.onnx.export(model, dummy_input, str(onnx_path), dynamo=False, **export_kwargs)
    except TypeError:
        torch.onnx.export(model, dummy_input, str(onnx_path), **export_kwargs)

    # Pastikan tidak ada external data file terpisah
    ext_data = Path(f"{onnx_path}.data")
    if ext_data.exists():
        proto = onnx.load(str(onnx_path), load_external_data=True)
        onnx.save_model(proto, str(onnx_path), save_as_external_data=False)
        ext_data.unlink()

    onnx_model = onnx.load(str(onnx_path))
    onnx.checker.check_model(onnx_model)

    # Verifikasi output ONNX vs PyTorch
    rng = np.random.default_rng(42)
    test_np = rng.standard_normal((1, 3, 224, 224), dtype=np.float32)
    with torch.inference_mode():
        pt_logits = model(torch.from_numpy(test_np)).numpy()

    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    ort_logits = session.run(["logits"], {"input": test_np})[0]

    max_diff = float(np.max(np.abs(pt_logits - ort_logits)))
    pt_top = int(np.argmax(pt_logits, axis=1)[0])
    ort_top = int(np.argmax(ort_logits, axis=1)[0])
    size_mb = onnx_path.stat().st_size / (1024 * 1024)

    print(
        f"{pth_name} ({num_classes} cls) -> {onnx_path.relative_to(BASE_DIR)} "
        f"({size_mb:.2f} MB) | max_diff={max_diff:.2e} | top_match={pt_top == ort_top} ({active_classes[ort_top]})"
    )
    assert max_diff < 1e-4, f"Perbedaan logits terlalu besar: {max_diff}"
    assert pt_top == ort_top, "Prediksi top-1 ONNX berbeda dengan PyTorch!"


if __name__ == "__main__":
    exported_models: list[str] = []
    pth_files = sorted(
        (p for p in BASE_DIR.glob("*.pth") if p.is_file() and "rwightman" not in p.name),
        key=lambda p: (0 if "_v3_" in p.name else (1 if "_v2_" in p.name else 2), p.name),
    )
    for pth_file in pth_files:
        onnx_file = pth_file.stem + ".onnx"
        export_checkpoint(pth_file.name, onnx_file)
        exported_models.append(onnx_file)

    # Salin model_meta_v2.json ke public/models/ agar frontend membaca daftar kelas dari file JSON
    shutil.copy2(META_PATH, OUT_DIR / "model_meta_v2.json")

    default_onnx = (
        "efficientnet_b0_v3_best.onnx"
        if "efficientnet_b0_v3_best.onnx" in exported_models
        else exported_models[0]
    )
    manifest = {
        "default_model": default_onnx,
        "available_models": exported_models,
        "meta_file": "model_meta_v2.json",
    }
    with (OUT_DIR / "classes.json").open("w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)

    print("ONNX_EXPORT_AND_VERIFICATION_PASSED")
