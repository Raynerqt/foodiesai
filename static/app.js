const CATEGORY_EMOJI = {
  "Makanan Utama": "🍛",
  "Sup & Berkuah": "🍲",
  "Jajanan & Kue": "🍡",
  "Salad & Segar": "🥗",
};

const state = {
  selectedFile: null,
  previewUrl: null,
  recipes: [],
  activeAlternatives: [],
  currentModelUsed: "",
  currentDevice: "",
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

function renderAlternatives(activeClassId) {
  el.alternativesList.innerHTML = "";
  if (state.activeAlternatives.length > 0) {
    state.activeAlternatives.forEach((alt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `alt-pill ${alt.class_id === activeClassId ? "active" : ""}`;
      btn.textContent = `${alt.name} (${alt.confidence_percent.toFixed(1)}%)`;
      btn.addEventListener("click", () => selectAlternative(alt));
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
  el.resModelMeta.textContent = `${state.currentModelUsed} · ${state.currentDevice.toUpperCase()}`;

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
    el.resModelMeta.textContent = `${state.currentModelUsed} · ${state.currentDevice.toUpperCase()}`;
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

async function selectAlternative(alt) {
  if (alt.class_id === "bukan_makanan" || alt.is_food === false) {
    renderNonFoodResult(alt);
    return;
  }
  try {
    const res = await fetch(`/api/recipes/${encodeURIComponent(alt.class_id)}`);
    if (!res.ok) throw new Error("Gagal memuat resep alternatif.");
    const recipe = await res.json();
    renderRecipeDetails(recipe, alt.confidence_percent, alt.class_id);
  } catch (err) {
    showError(err.message || "Terjadi kesalahan saat memuat resep.");
  }
}

async function runPrediction() {
  if (!state.selectedFile) return;

  showError("");
  setResultView("loading");
  el.predictBtn.disabled = true;

  const formData = new FormData();
  formData.append("file", state.selectedFile);
  formData.append("model_name", el.modelSelect.value);
  formData.append("top_k", "3");

  try {
    const res = await fetch("/api/predict", {
      method: "POST",
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Gagal memproses gambar.");
    }

    state.currentModelUsed = data.model_used;
    state.currentDevice = data.device;
    state.activeAlternatives = data.alternatives || [];

    if (data.is_food === false || !data.recipe) {
      renderNonFoodResult(data.prediction);
    } else {
      renderRecipeDetails(
        data.recipe,
        data.prediction.confidence_percent,
        data.prediction.class_id
      );
    }
  } catch (err) {
    setResultView("empty");
    showError(err.message || "Terjadi kesalahan saat menghubungi server.");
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

async function applyManualSelection() {
  const classId = el.manualFoodSelect?.value;
  if (!classId) return;
  try {
    const res = await fetch(`/api/recipes/${encodeURIComponent(classId)}`);
    if (!res.ok) throw new Error(`Resep untuk '${classId}' tidak ditemukan.`);
    const recipe = await res.json();
    renderRecipeDetails(recipe, "MANUAL", classId);
    el.manualPickerPanel?.classList.add("hidden");
  } catch (err) {
    showError(err.message || "Gagal memuat resep pilihan manual.");
  }
}

function renderCatalog() {
  const query = el.catalogSearch.value.trim().toLowerCase();
  const category = el.categoryFilter.value;

  const filtered = state.recipes.filter((item) => {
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
    const [healthRes, recipesRes] = await Promise.all([
      fetch("/api/health"),
      fetch("/api/recipes"),
    ]);

    if (!healthRes.ok) throw new Error("Server health check gagal.");
    const health = await healthRes.json();

    el.modelStatus?.classList.add("ready");
    if (el.statusText) {
      el.statusText.textContent = `Siap · ${health.device.toUpperCase()} · ${health.num_classes} Kelas`;
    }

    if (Array.isArray(health.available_models) && health.available_models.length > 0) {
      el.modelSelect.innerHTML = "";
      health.available_models.forEach((name) => {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        if (name === health.default_model) opt.selected = true;
        el.modelSelect.appendChild(opt);
      });
    }

    if (recipesRes.ok) {
      const recipesPayload = await recipesRes.json();
      state.recipes = recipesPayload.recipes || [];
      renderCatalog();
      populateManualFoodOptions(state.recipes);
    }
  } catch (err) {
    el.modelStatus?.classList.add("error");
    if (el.statusText) {
      el.statusText.textContent = "Server tidak terhubung";
    }
    showError("Gagal memuat status model dari backend FastAPI.");
  }
}

initApp();
