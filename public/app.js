const ORT_WASM_CDN = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD = [0.229, 0.224, 0.225];
const RESIZE_SHORT = 256;
const CROP_SIZE = 224;

const CATEGORY_EMOJI = {
  "Makanan Utama": "🍛",
  "Sup & Berkuah": "🍲",
  "Jajanan & Kue": "🍡",
  "Salad & Segar": "🥗",
};

const state = {
  selectedFile: null,
  previewUrl: null,
  classes: [],
  nonFoodClass: "bukan_makanan",
  recipesMap: {},
  recipesList: [],
  sessions: new Map(),
  activeAlternatives: [],
  currentModelUsed: "",
  lastInferenceMs: null,
  currentRecipe: null,
};

const el = {
  navTabs: document.querySelectorAll(".nav-tab"),
  tabPanels: document.querySelectorAll(".tab-panel"),
  modelStatus: document.getElementById("modelStatus"),
  statusText: document.getElementById("statusText"),
  modelSelect: document.getElementById("modelSelect"),
  dropZone: document.getElementById("dropZone"),
  fileInput: document.getElementById("fileInput"),
  dropPlaceholder: document.getElementById("dropPlaceholder"),
  previewContainer: document.getElementById("previewContainer"),
  previewImage: document.getElementById("previewImage"),
  clearBtn: document.getElementById("clearBtn"),
  predictBtn: document.getElementById("predictBtn"),
  errorBox: document.getElementById("errorBox"),
  sampleBtns: document.querySelectorAll(".sample-btn"),
  openCatalogBtn: document.getElementById("openCatalogBtn"),
  emptyResult: document.getElementById("emptyResult"),
  loadingResult: document.getElementById("loadingResult"),
  recipeResult: document.getElementById("recipeResult"),
  resRegion: document.getElementById("resRegion"),
  resCategory: document.getElementById("resCategory"),
  resName: document.getElementById("resName"),
  resDesc: document.getElementById("resDesc"),
  resConfidence: document.getElementById("resConfidence"),
  resConfidenceBar: document.getElementById("resConfidenceBar"),
  resModelMeta: document.getElementById("resModelMeta"),
  alternativesList: document.getElementById("alternativesList"),
  manualToggleBtn: document.getElementById("manualToggleBtn"),
  manualPickerPanel: document.getElementById("manualPickerPanel"),
  manualFoodSelect: document.getElementById("manualFoodSelect"),
  manualApplyBtn: document.getElementById("manualApplyBtn"),
  copyRecipeBtn: document.getElementById("copyRecipeBtn"),
  resPrep: document.getElementById("resPrep"),
  resCook: document.getElementById("resCook"),
  resServings: document.getElementById("resServings"),
  resDifficulty: document.getElementById("resDifficulty"),
  ingredientsProgress: document.getElementById("ingredientsProgress"),
  resIngredients: document.getElementById("resIngredients"),
  resSteps: document.getElementById("resSteps"),
  resTipBox: document.getElementById("resTipBox"),
  resTip: document.getElementById("resTip"),
  nonFoodNotice: document.getElementById("nonFoodNotice"),
  recipeDetailsSection: document.getElementById("recipeDetailsSection"),
  catalogSearch: document.getElementById("catalogSearch"),
  categoryFilter: document.getElementById("categoryFilter"),
  catalogGrid: document.getElementById("catalogGrid"),
};

function switchTab(tabId) {
  el.navTabs.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabId);
  });
  el.tabPanels.forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tabId}`);
  });
}

function showError(message) {
  if (!message) {
    el.errorBox.classList.add("hidden");
    el.errorBox.textContent = "";
    return;
  }
  el.errorBox.textContent = message;
  el.errorBox.classList.remove("hidden");
}

function setSelectedFile(file) {
  showError("");
  if (!file || !file.type.startsWith("image/")) {
    showError("Mohon pilih file gambar yang valid (JPG, PNG, WEBP).");
    return;
  }

  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl);
  }

  state.selectedFile = file;
  state.previewUrl = URL.createObjectURL(file);

  el.previewImage.src = state.previewUrl;
  el.dropPlaceholder.classList.add("hidden");
  el.previewContainer.classList.remove("hidden");
  el.predictBtn.disabled = false;
}

function clearSelectedFile(e) {
  if (e) e.stopPropagation();
  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl);
  }
  state.selectedFile = null;
  state.previewUrl = null;
  el.fileInput.value = "";
  el.previewImage.removeAttribute("src");
  el.previewContainer.classList.add("hidden");
  el.dropPlaceholder.classList.remove("hidden");
  el.predictBtn.disabled = true;
  showError("");
}

function setResultView(mode) {
  el.emptyResult.classList.toggle("hidden", mode !== "empty");
  el.loadingResult.classList.toggle("hidden", mode !== "loading");
  el.recipeResult.classList.toggle("hidden", mode !== "recipe");
  if (mode === "loading") {
    el.manualPickerPanel?.classList.add("hidden");
    if (el.manualFoodSelect) el.manualFoodSelect.value = "";
    if (el.manualApplyBtn) el.manualApplyBtn.disabled = true;
  }
}

function updateIngredientsProgress() {
  const boxes = el.resIngredients.querySelectorAll('input[type="checkbox"]');
  const checked = el.resIngredients.querySelectorAll('input[type="checkbox"]:checked').length;
  el.ingredientsProgress.textContent = `${checked}/${boxes.length} siap`;
}

async function copyCurrentRecipe() {
  const r = state.currentRecipe;
  if (!r) return;

  const lines = [
    `*${r.name}* (${r.region || "Nusantara"})`,
    r.description || "",
    "",
    `⏱️ Persiapan: ${r.prep_time || "-"} | 🔥 Masak: ${r.cook_time || "-"} | 🍽️ Porsi: ${r.servings || "-"}`,
    "",
    "*Bahan-bahan:*",
    ...(r.ingredients || []).map((item) => `- ${item}`),
    "",
    "*Langkah Pembuatan:*",
    ...(r.steps || []).map((step, i) => `${i + 1}. ${step}`),
  ];
  if (r.tips) {
    lines.push("", `💡 *Tips:* ${r.tips}`);
  }

  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    el.copyRecipeBtn.textContent = "✓ Tersalin!";
    setTimeout(() => {
      el.copyRecipeBtn.textContent = "📋 Salin Resep";
    }, 1800);
  } catch {
    showError("Browser tidak mengizinkan salin otomatis ke clipboard.");
  }
}

async function getOrLoadSession(modelName) {
  if (state.sessions.has(modelName)) {
    return state.sessions.get(modelName);
  }

  if (typeof ort === "undefined") {
    throw new Error("Library ONNX Runtime Web belum termuat. Periksa koneksi internetmu.");
  }

  ort.env.wasm.wasmPaths = ORT_WASM_CDN;
  ort.env.wasm.numThreads = 1;

  const modelUrl = `./models/${encodeURIComponent(modelName)}`;
  const session = await ort.InferenceSession.create(modelUrl, {
    executionProviders: ["wasm"],
  });
  state.sessions.set(modelName, session);
  return session;
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gambar tidak dapat dibaca."));
    };
    img.src = url;
  });
}

async function preprocessImageToTensor(file) {
  const decoded = await decodeImageSource(file);
  try {
    const { source, width, height } = decoded;
    if (!width || !height) {
      throw new Error("Dimensi gambar tidak valid.");
    }

    // Samakan persis dengan torchvision: Resize(256) lalu CenterCrop(224)
    const scale = RESIZE_SHORT / Math.min(width, height);
    const resizedW = Math.max(CROP_SIZE, Math.round(width * scale));
    const resizedH = Math.max(CROP_SIZE, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = resizedW;
    canvas.height = resizedH;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, resizedW, resizedH);

    const sx = Math.floor((resizedW - CROP_SIZE) / 2);
    const sy = Math.floor((resizedH - CROP_SIZE) / 2);
    const { data } = ctx.getImageData(sx, sy, CROP_SIZE, CROP_SIZE);

    const planeSize = CROP_SIZE * CROP_SIZE;
    const floatData = new Float32Array(3 * planeSize);

    for (let i = 0; i < planeSize; i++) {
      const rgbaIdx = i * 4;
      floatData[i] = (data[rgbaIdx] / 255.0 - IMAGENET_MEAN[0]) / IMAGENET_STD[0];
      floatData[planeSize + i] =
        (data[rgbaIdx + 1] / 255.0 - IMAGENET_MEAN[1]) / IMAGENET_STD[1];
      floatData[2 * planeSize + i] =
        (data[rgbaIdx + 2] / 255.0 - IMAGENET_MEAN[2]) / IMAGENET_STD[2];
    }

    return new ort.Tensor("float32", floatData, [1, 3, CROP_SIZE, CROP_SIZE]);
  } finally {
    decoded.cleanup();
  }
}

function softmax(logits) {
  let maxVal = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > maxVal) maxVal = logits[i];
  }
  const exps = new Float64Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    const val = Math.exp(logits[i] - maxVal);
    exps[i] = val;
    sum += val;
  }
  const probs = new Array(logits.length);
  for (let i = 0; i < logits.length; i++) {
    probs[i] = exps[i] / sum;
  }
  return probs;
}

function renderAlternatives(activeClassId) {
  el.alternativesList.innerHTML = "";
  if (state.activeAlternatives.length > 0) {
    state.activeAlternatives.forEach((alt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `alt-pill ${alt.class_id === activeClassId ? "active" : ""}`;
      btn.textContent = `${alt.name} (${alt.confidence_percent.toFixed(1)}%)`;
      btn.addEventListener("click", () => {
        if (alt.class_id === state.nonFoodClass) {
          renderNonFoodResult(alt);
          return;
        }
        const recipeObj = state.recipesMap[alt.class_id];
        if (recipeObj) {
          renderRecipeDetails(
            { class_id: alt.class_id, ...recipeObj },
            alt.confidence_percent,
            alt.class_id
          );
        }
      });
      el.alternativesList.appendChild(btn);
    });
  }
}

function renderNonFoodResult(prediction) {
  state.currentRecipe = null;
  el.copyRecipeBtn.classList.add("hidden");

  el.resRegion.textContent = "Non-Kuliner";
  el.resCategory.textContent = "Deteksi Gambar";
  el.resName.textContent = "Bukan makanan Indonesia";
  el.resDesc.textContent =
    "Model mendeteksi gambar yang diunggah bukan makanan Indonesia (kelas bukan_makanan), sehingga resep tidak ditampilkan.";

  const conf = prediction.confidence_percent ?? 0;
  el.resConfidence.textContent = `${conf.toFixed(1)}%`;
  el.resConfidenceBar.style.width = `${Math.min(100, Math.max(2, conf))}%`;
  const timeSuffix = state.lastInferenceMs !== null ? ` · ${state.lastInferenceMs} ms` : "";
  el.resModelMeta.textContent = `${state.currentModelUsed} · Browser WASM${timeSuffix}`;

  el.nonFoodNotice.classList.remove("hidden");
  el.recipeDetailsSection.classList.add("hidden");
  renderAlternatives(prediction.class_id);
  setResultView("recipe");
}

function renderRecipeDetails(recipe, confidencePercent = null, activeClassId = null) {
  state.currentRecipe = recipe;
  el.copyRecipeBtn.textContent = "📋 Salin Resep";
  el.copyRecipeBtn.classList.remove("hidden");
  el.nonFoodNotice.classList.add("hidden");
  el.recipeDetailsSection.classList.remove("hidden");

  el.resRegion.textContent = recipe.region || "Nusantara";
  el.resCategory.textContent = recipe.category || "Kuliner";
  el.resName.textContent = recipe.name;
  el.resDesc.textContent = recipe.description || "";

  if (confidencePercent === "MANUAL") {
    el.resConfidence.textContent = "Manual";
    el.resConfidenceBar.style.width = "100%";
    el.resModelMeta.textContent = `Pilihan manual · ${recipe.class_id}`;
  } else if (confidencePercent !== null) {
    el.resConfidence.textContent = `${confidencePercent.toFixed(1)}%`;
    el.resConfidenceBar.style.width = `${Math.min(100, Math.max(2, confidencePercent))}%`;
    const timeSuffix = state.lastInferenceMs !== null ? ` · ${state.lastInferenceMs} ms` : "";
    el.resModelMeta.textContent = `${state.currentModelUsed} · Browser WASM${timeSuffix}`;
  } else {
    el.resConfidence.textContent = "Katalog";
    el.resConfidenceBar.style.width = "100%";
    el.resModelMeta.textContent = `Kelas #${recipe.index} (${recipe.class_id})`;
  }

  el.resPrep.textContent = recipe.prep_time || "-";
  el.resCook.textContent = recipe.cook_time || "-";
  el.resServings.textContent = recipe.servings || "-";
  el.resDifficulty.textContent = recipe.difficulty || "-";

  el.resIngredients.innerHTML = "";
  (recipe.ingredients || []).forEach((item) => {
    const li = document.createElement("li");
    li.className = "ingredient-item";

    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.addEventListener("change", updateIngredientsProgress);

    const span = document.createElement("span");
    span.textContent = item;

    label.appendChild(checkbox);
    label.appendChild(span);
    li.appendChild(label);
    el.resIngredients.appendChild(li);
  });
  updateIngredientsProgress();

  el.resSteps.innerHTML = "";
  (recipe.steps || []).forEach((step) => {
    const li = document.createElement("li");
    li.textContent = step;
    li.addEventListener("click", () => li.classList.toggle("step-done"));
    el.resSteps.appendChild(li);
  });

  if (recipe.tips) {
    el.resTip.textContent = recipe.tips;
    el.resTipBox.classList.remove("hidden");
  } else {
    el.resTipBox.classList.add("hidden");
  }

  renderAlternatives(activeClassId || recipe.class_id);
  setResultView("recipe");
}

async function runPrediction() {
  if (!state.selectedFile) return;

  showError("");
  setResultView("loading");
  el.predictBtn.disabled = true;

  const modelName = el.modelSelect.value;

  try {
    const t0 = performance.now();
    const [session, inputTensor] = await Promise.all([
      getOrLoadSession(modelName),
      preprocessImageToTensor(state.selectedFile),
    ]);

    const inputName = session.inputNames[0] || "input";
    const outputName = session.outputNames[0] || "logits";
    const outputs = await session.run({ [inputName]: inputTensor });
    const logits = outputs[outputName].data;

    const probs = softmax(logits);
    const ranked = probs
      .map((prob, idx) => ({
        class_id: state.classes[idx],
        class_index: idx,
        confidence: prob,
        confidence_percent: Math.round(prob * 10000) / 100,
      }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3)
      .map((item) => {
        if (item.class_id === state.nonFoodClass) {
          return {
            ...item,
            name: "Bukan Makanan Indonesia",
            region: "Non-Kuliner",
            category: "Deteksi Gambar",
          };
        }
        const meta = state.recipesMap[item.class_id] || {};
        return {
          ...item,
          name: meta.name || item.class_id,
          region: meta.region || "Nusantara",
          category: meta.category || "Kuliner",
        };
      });

    state.lastInferenceMs = Math.round(performance.now() - t0);
    state.currentModelUsed = modelName;
    state.activeAlternatives = ranked;

    const top = ranked[0];
    if (top.class_id === state.nonFoodClass) {
      renderNonFoodResult(top);
      return;
    }

    const recipe = state.recipesMap[top.class_id];
    if (!recipe) {
      throw new Error(`Resep untuk kelas '${top.class_id}' tidak ditemukan.`);
    }

    renderRecipeDetails(
      { class_id: top.class_id, ...recipe },
      top.confidence_percent,
      top.class_id
    );
  } catch (err) {
    setResultView("empty");
    showError(err.message || "Terjadi kesalahan saat menganalisis gambar.");
  } finally {
    el.predictBtn.disabled = !state.selectedFile;
  }
}

async function handleSampleClick(btn) {
  const sampleUrl = btn.dataset.sample;
  const filename = btn.dataset.label || "sample.jpg";
  if (!sampleUrl) return;

  try {
    showError("");
    const res = await fetch(sampleUrl);
    if (!res.ok) throw new Error("Gagal memuat foto contoh.");
    const blob = await res.blob();
    const file = new File([blob], filename, { type: blob.type || "image/jpeg" });
    setSelectedFile(file);
    await runPrediction();
  } catch (err) {
    showError(err.message || "Gagal memproses foto contoh.");
  }
}

function populateManualFoodOptions(recipesList) {
  if (!el.manualFoodSelect) return;
  el.manualFoodSelect.innerHTML = '<option value="">-- Pilih makanan --</option>';
  [...recipesList]
    .sort((a, b) => a.name.localeCompare(b.name, "id"))
    .forEach((item) => {
      const opt = document.createElement("option");
      opt.value = item.class_id;
      opt.textContent = `${item.name} (${item.region})`;
      el.manualFoodSelect.appendChild(opt);
    });
}

function applyManualSelection() {
  const classId = el.manualFoodSelect?.value;
  if (!classId) return;
  const recipeObj = state.recipesMap[classId];
  if (!recipeObj) {
    showError(`Resep untuk kelas '${classId}' tidak ditemukan.`);
    return;
  }
  state.lastInferenceMs = null;
  renderRecipeDetails({ class_id: classId, ...recipeObj }, "MANUAL", classId);
  el.manualPickerPanel?.classList.add("hidden");
}

function renderCatalog() {
  const query = el.catalogSearch.value.trim().toLowerCase();
  const category = el.categoryFilter.value;

  const filtered = state.recipesList.filter((item) => {
    const matchCategory = category === "ALL" || item.category === category;
    const matchQuery =
      !query ||
      item.name.toLowerCase().includes(query) ||
      item.region.toLowerCase().includes(query) ||
      item.class_id.toLowerCase().includes(query);
    return matchCategory && matchQuery;
  });

  el.catalogGrid.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "Tidak ada resep yang cocok dengan pencarianmu.";
    el.catalogGrid.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const card = document.createElement("article");
    card.className = "catalog-card";

    const top = document.createElement("div");

    const topRow = document.createElement("div");
    topRow.className = "catalog-card-top";

    const badges = document.createElement("div");
    const region = document.createElement("span");
    region.className = "badge-region";
    region.textContent = item.region;

    const cat = document.createElement("span");
    cat.className = "badge-category";
    cat.textContent = item.category;

    badges.appendChild(region);
    badges.appendChild(cat);

    const emoji = document.createElement("span");
    emoji.className = "catalog-emoji";
    emoji.textContent = CATEGORY_EMOJI[item.category] || "🍽️";

    topRow.appendChild(badges);
    topRow.appendChild(emoji);

    const title = document.createElement("h3");
    title.textContent = item.name;

    const desc = document.createElement("p");
    desc.textContent = item.description;

    top.appendChild(topRow);
    top.appendChild(title);
    top.appendChild(desc);

    const footer = document.createElement("div");
    footer.className = "catalog-card-footer";
    footer.innerHTML = `<span>⏱️ ${item.cook_time} · ${item.difficulty || "Sedang"}</span><span>Lihat Resep →</span>`;

    card.appendChild(top);
    card.appendChild(footer);

    card.addEventListener("click", () => {
      state.activeAlternatives = [];
      state.lastInferenceMs = null;
      renderRecipeDetails(item, null, item.class_id);
      switchTab("detect");
      document.getElementById("resultCard").scrollIntoView({ behavior: "smooth" });
    });

    el.catalogGrid.appendChild(card);
  });
}

async function initApp() {
  el.navTabs.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  el.dropZone.addEventListener("click", () => el.fileInput.click());
  el.dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      el.fileInput.click();
    }
  });

  el.fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  });

  el.dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    el.dropZone.classList.add("drag-over");
  });

  el.dropZone.addEventListener("dragleave", () => {
    el.dropZone.classList.remove("drag-over");
  });

  el.dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    el.dropZone.classList.remove("drag-over");
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setSelectedFile(e.dataTransfer.files[0]);
    }
  });

  document.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) setSelectedFile(file);
        break;
      }
    }
  });

  el.sampleBtns.forEach((btn) => {
    btn.addEventListener("click", () => handleSampleClick(btn));
  });

  el.clearBtn.addEventListener("click", clearSelectedFile);
  el.predictBtn.addEventListener("click", runPrediction);
  el.copyRecipeBtn.addEventListener("click", copyCurrentRecipe);
  if (el.manualToggleBtn && el.manualPickerPanel) {
    el.manualToggleBtn.addEventListener("click", () => {
      el.manualPickerPanel.classList.toggle("hidden");
    });
  }
  if (el.manualFoodSelect && el.manualApplyBtn) {
    el.manualFoodSelect.addEventListener("change", () => {
      el.manualApplyBtn.disabled = !el.manualFoodSelect.value;
      if (el.manualFoodSelect.value) {
        applyManualSelection();
      }
    });
    el.manualApplyBtn.addEventListener("click", applyManualSelection);
  }
  if (el.openCatalogBtn) {
    el.openCatalogBtn.addEventListener("click", () => switchTab("catalog"));
  }
  el.catalogSearch.addEventListener("input", renderCatalog);
  el.categoryFilter.addEventListener("change", renderCatalog);

  try {
    const [manifestRes, recipesRes] = await Promise.all([
      fetch("./models/classes.json"),
      fetch("./data/recipes.json"),
    ]);

    if (!manifestRes.ok || !recipesRes.ok) {
      throw new Error("Gagal memuat metadata model atau database resep.");
    }

    const manifest = await manifestRes.json();
    const metaFile = manifest.meta_file || "model_meta_v2.json";
    const modelMetaRes = await fetch(`./models/${encodeURIComponent(metaFile)}`);
    if (!modelMetaRes.ok) {
      throw new Error(`Gagal memuat ${metaFile}.`);
    }

    const modelMeta = await modelMetaRes.json();
    const recipes = await recipesRes.json();

    state.classes = modelMeta.class_names || [];
    state.nonFoodClass = modelMeta.non_food_class || "bukan_makanan";
    state.recipesMap = recipes;
    state.recipesList = Object.entries(recipes)
      .map(([class_id, data]) => ({ class_id, ...data }))
      .sort((a, b) => (a.index ?? 999) - (b.index ?? 999));

    if (Array.isArray(manifest.available_models) && manifest.available_models.length > 0) {
      el.modelSelect.innerHTML = "";
      manifest.available_models.forEach((name) => {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        if (name === manifest.default_model) opt.selected = true;
        el.modelSelect.appendChild(opt);
      });
    }

    renderCatalog();
    populateManualFoodOptions(state.recipesList);

    // Preload model ONNX default agar prediksi pertama langsung cepat
    await getOrLoadSession(el.modelSelect.value);
    el.modelStatus?.classList.add("ready");
    if (el.statusText) {
      el.statusText.textContent = `Siap · ONNX Web · ${state.classes.length} Kelas`;
    }
  } catch (err) {
    el.modelStatus?.classList.add("error");
    if (el.statusText) {
      el.statusText.textContent = "Gagal memuat model ONNX";
    }
    showError(err.message || "Gagal menginisialisasi model ONNX di browser.");
  }
}

initApp();
