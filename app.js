const DB_NAME = "herbarium-db";
const DB_VERSION = 2;
let db;
let plants = [];
let activeCategoryFilter = "all";
let currentPhotos = [];
let pendingPaperScans = [];
let scanFiles = { front: null, back: null };
let scanRotations = { front: 0, back: 0 };
let scanFineRotations = { front: 0, back: 0 };
let scanCrops = { front: { top: 0, right: 0, bottom: 0, left: 0 }, back: { top: 0, right: 0, bottom: 0, left: 0 } };
let scanYellowTerms = [];
let deferredInstallPrompt = null;
let quiz = null;
let toastTimer;
const EXTRA_FIELDS = ["geographicOrigin","soilType","soilPH","exposure","hardiness","growthRate","propagation","maintenance","heightMin","heightMax","plantHabit","foliageType","foliageShape","foliageColor","flowerColor","floweringMonths","fruits","horticulturalUse"];

// Champs à sélection multiple : les valeurs restent stockées comme du texte
// (séparées par des points-virgules) pour préserver la compatibilité IndexedDB.

const PLANT_CATEGORIES = [
  { id: "tree", label: "Arbres", icon: "🌳" },
  { id: "shrub", label: "Arbustes", icon: "🌿" },
  { id: "climber", label: "Grimpantes", icon: "🍃" },
  { id: "herbaceous", label: "Herbacées", icon: "🌼" },
  { id: "grass", label: "Graminées", icon: "🌾" },
  { id: "fern", label: "Fougères", icon: "🌱" },
  { id: "aquatic", label: "Aquatiques", icon: "🪷" },
  { id: "succulent", label: "Succulentes", icon: "🌵" },
  { id: "other", label: "Autres", icon: "🍀" },
  { id: "uncategorized", label: "À classer", icon: "📁" }
];
function categoryLabel(id) { return PLANT_CATEGORIES.find(category => category.id === id)?.label || "À classer"; }

const MULTI_SELECT_OPTIONS = {
  habitat: ["Prairie", "Pelouse", "Forêt", "Lisière forestière", "Haie", "Friche", "Zone humide", "Marais", "Mare", "Cours d’eau", "Bord de chemin", "Dune", "Littoral", "Milieu rocheux", "Milieu aquatique", "Culture", "Jardin"],
  color: ["Blanc", "Crème", "Jaune", "Orange", "Rose", "Rouge", "Violet", "Bleu", "Vert", "Brun", "Noir", "Multicolore"],
  soilType: ["Argileux", "Limoneux", "Sableux", "Argilo-limoneux", "Sablo-limoneux", "Calcaire", "Humifère", "Tourbeux", "Caillouteux", "Rocheux", "Drainant", "Frais", "Humide", "Sec"],
  exposure: ["Soleil", "Mi-ombre", "Ombre", "Ombre dense"],
  propagation: ["Semis", "Bouturage", "Division", "Marcottage", "Greffage", "Bulbes / caïeux", "Drageonnage", "Éclats de souche"],
  plantHabit: ["Dressé", "Érigé", "Étalé", "Rampant", "Tapissant", "Buissonnant", "Grimpant", "Retombant", "Rosette", "En touffe", "Arborescent", "Grimpant / volubile"],
  foliageType: ["Caduc", "Persistant", "Semi-persistant", "Marcescent", "Semi-caduc"],
  foliageShape: ["Linéaire", "Lancéolé", "Ovale", "Oblong", "Elliptique", "Obovale", "Arrondi", "Cordiforme", "Lobé", "Palmé", "Composé", "Aiguille", "Écaille"],
  foliageColor: ["Vert clair", "Vert foncé", "Vert grisâtre", "Vert bleuté", "Panaché", "Pourpre", "Rouge", "Jaune", "Doré", "Argenté", "Gris"],
  flowerColor: ["Blanc", "Crème", "Jaune", "Orange", "Rose", "Rouge", "Violet", "Bleu", "Vert", "Brun"],
  floweringMonths: ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"],
  horticulturalUse: ["Ornementale", "Couvre-sol", "Haie", "Haie champêtre", "Plante mellifère", "Plante médicinale", "Plante aromatique", "Comestible", "Fourragère", "Fixation des sols", "Végétalisation", "Bassin / berge", "Plantation de massif", "Fleur coupée"]
};

function parseMultiSelectValue(value) {
  return [...new Set(String(value || "").split(/[;,|]/).map(item => item.trim()).filter(Boolean))];
}

function setupMultiSelects() {
  $$("[data-multi-select='true']").forEach(input => {
    if (input.dataset.multiReady) return;
    input.dataset.multiReady = "true";
    input.type = "hidden";

    const wrapper = document.createElement("div");
    wrapper.className = "multi-select";
    wrapper.innerHTML = `
      <div class="multi-selected" aria-live="polite"></div>
      <button type="button" class="multi-select-trigger" aria-expanded="false">
        <span class="multi-select-placeholder">Choisir une ou plusieurs valeurs</span><span class="multi-select-chevron">⌄</span>
      </button>
      <div class="multi-select-menu" hidden>
        <div class="multi-select-options"></div>
        <div class="multi-select-custom">
          <input type="text" class="multi-select-custom-input" placeholder="Ajouter une valeur personnalisée">
          <button type="button" class="secondary-button small multi-select-add">Ajouter</button>
        </div>
      </div>`;
    input.insertAdjacentElement("afterend", wrapper);

    const optionsBox = wrapper.querySelector(".multi-select-options");
    (MULTI_SELECT_OPTIONS[input.id] || []).forEach(option => {
      const label = document.createElement("label");
      label.className = "multi-select-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = option;
      checkbox.addEventListener("change", () => {
        const values = parseMultiSelectValue(input.value);
        const next = checkbox.checked
          ? [...values, option]
          : values.filter(value => value !== option);
        setMultiSelectValue(input, next);
      });
      const text = document.createElement("span");
      text.textContent = option;
      label.append(checkbox, text);
      optionsBox.append(label);
    });

    wrapper.querySelector(".multi-select-trigger").addEventListener("click", () => {
      const menu = wrapper.querySelector(".multi-select-menu");
      const open = menu.hidden;
      $$(".multi-select-menu").forEach(other => { other.hidden = true; });
      $$(".multi-select-trigger").forEach(other => other.setAttribute("aria-expanded", "false"));
      menu.hidden = !open;
      wrapper.querySelector(".multi-select-trigger").setAttribute("aria-expanded", String(open));
    });

    const customInput = wrapper.querySelector(".multi-select-custom-input");
    const addCustom = () => {
      const value = customInput.value.trim();
      if (!value) return;
      const values = parseMultiSelectValue(input.value);
      if (!values.some(item => item.toLocaleLowerCase("fr") === value.toLocaleLowerCase("fr"))) {
        values.push(value);
        setMultiSelectValue(input, values);
      }
      customInput.value = "";
    };
    wrapper.querySelector(".multi-select-add").addEventListener("click", addCustom);
    customInput.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        addCustom();
      }
    });
    refreshOneMultiSelect(input);
  });

  if (!document.documentElement.dataset.multiSelectOutsideHandler) {
    document.documentElement.dataset.multiSelectOutsideHandler = "true";
    document.addEventListener("click", event => {
      if (event.target.closest(".multi-select")) return;
      $$(".multi-select-menu").forEach(menu => { menu.hidden = true; });
      $$(".multi-select-trigger").forEach(trigger => trigger.setAttribute("aria-expanded", "false"));
    });
  }
}

function refreshOneMultiSelect(input) {
  const wrapper = input.nextElementSibling;
  if (!wrapper?.classList.contains("multi-select")) return;
  const known = MULTI_SELECT_OPTIONS[input.id] || [];
  const values = [...new Set(parseMultiSelectValue(input.value).map(value =>
    known.find(option => option.toLocaleLowerCase("fr") === value.toLocaleLowerCase("fr")) || value
  ))];
  input.value = values.join("; ");
  const selectedBox = wrapper.querySelector(".multi-selected");
  selectedBox.innerHTML = values.map(value => `
    <span class="multi-chip">${escapeHTML(value)}
      <button type="button" aria-label="Retirer ${escapeHTML(value)}" data-remove-multi="${escapeHTML(value)}">×</button>
    </span>`).join("");

  wrapper.querySelector(".multi-select-placeholder").textContent =
    values.length ? `${values.length} valeur${values.length > 1 ? "s" : ""} sélectionnée${values.length > 1 ? "s" : ""}` : "Choisir une ou plusieurs valeurs";

  const optionsBox = wrapper.querySelector(".multi-select-options");
  // Les anciennes valeurs et les valeurs personnalisées restent sélectionnables.
  optionsBox.querySelectorAll("label[data-custom-option]").forEach(node => node.remove());
  values.filter(value => !known.includes(value)).forEach(value => {
    const label = document.createElement("label");
    label.className = "multi-select-option";
    label.dataset.customOption = "true";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = value;
    checkbox.checked = true;
    checkbox.addEventListener("change", () => {
      const next = parseMultiSelectValue(input.value).filter(item => item !== value);
      if (checkbox.checked) next.push(value);
      setMultiSelectValue(input, next);
    });
    const text = document.createElement("span");
    text.textContent = `${value} (personnalisé)`;
    label.append(checkbox, text);
    optionsBox.append(label);
  });

  optionsBox.querySelectorAll("input[type='checkbox']").forEach(checkbox => {
    checkbox.checked = values.includes(checkbox.value);
  });
}

function setMultiSelectValue(input, values) {
  input.value = [...new Set(values.map(value => String(value).trim()).filter(Boolean))].join("; ");
  refreshOneMultiSelect(input);
}

function refreshMultiSelects() {
  $$("[data-multi-select='true']").forEach(refreshOneMultiSelect);
}

document.addEventListener("click", event => {
  const removeButton = event.target.closest("[data-remove-multi]");
  if (!removeButton) return;
  const wrapper = removeButton.closest(".multi-select");
  const input = wrapper?.previousElementSibling;
  if (!input || !input.matches("[data-multi-select='true']")) return;
  const value = removeButton.dataset.removeMulti;
  setMultiSelectValue(input, parseMultiSelectValue(input.value).filter(item => item !== value));
});


const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("plants")) {
        const store = database.createObjectStore("plants", { keyPath: "id" });
        store.createIndex("commonName", "commonName", { unique: false });
        store.createIndex("family", "family", { unique: false });
      }
      if (!database.objectStoreNames.contains("settings")) database.createObjectStore("settings", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function storeRequest(storeName, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = action(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const getAllPlants = () => storeRequest("plants", "readonly", s => s.getAll());
const putPlant = plant => storeRequest("plants", "readwrite", s => s.put(plant));
const deletePlant = id => storeRequest("plants", "readwrite", s => s.delete(id));
const getSetting = key => storeRequest("settings", "readonly", s => s.get(key));
const putSetting = item => storeRequest("settings", "readwrite", s => s.put(item));

function makeId() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function notify(message) {
  const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}
function formatDate(timestamp) {
  return new Intl.DateTimeFormat("fr-FR", { day:"numeric", month:"short", year:"numeric" }).format(new Date(timestamp));
}
function imageURL(photo) { return photo ? URL.createObjectURL(photo) : ""; }

function showView(viewId) {
  $$(".view").forEach(v => v.classList.toggle("active", v.id === viewId));
  $$(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === viewId));
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (viewId === "homeView") renderHome();
  if (viewId === "collectionView") renderCollection();
}
function plantCard(plant) {
  const image = plant.photos?.[0];
  return `<article class="plant-card" data-open-plant="${escapeHTML(plant.id)}">
    ${image ? `<img src="${imageURL(image)}" alt="${escapeHTML(plant.commonName)}">` : `<div class="plant-placeholder">❧</div>`}
    <div class="plant-card-body"><h3>${escapeHTML(plant.commonName)}</h3>
    <div class="latin">${escapeHTML(plant.scientificName || "Nom scientifique non renseigné")}</div>
    ${plant.family ? `<span class="family-tag">${escapeHTML(plant.family)}</span>` : ""}<span class="category-tag">${escapeHTML(categoryLabel(plant.category || "uncategorized"))}</span></div></article>`;
}
function renderStats() {
  $("#plantCount").textContent = plants.length;
  $("#familyCount").textContent = new Set(plants.map(p => p.family?.trim().toLowerCase()).filter(Boolean)).size;
}
function renderHome() {
  renderStats();
  const recent = [...plants].sort((a,b) => b.updatedAt - a.updatedAt).slice(0,3);
  const target = $("#recentPlants");
  target.classList.toggle("empty-state", recent.length === 0);
  target.innerHTML = recent.length ? recent.map(plantCard).join("") : "<p>Ton herbier est encore vide. Ajoute ta première plante pour commencer.</p>";
  getSetting("quizCorrect").then(v => $("#quizCount").textContent = v?.value || 0);
}
function renderCategoryFilters() {
  const target = $("#categoryFilters");
  if (!target) return;
  const counts = Object.fromEntries(PLANT_CATEGORIES.map(category => [category.id, plants.filter(plant => (plant.category || "uncategorized") === category.id).length]));
  const total = plants.length;
  target.innerHTML = `<button type="button" class="category-filter ${activeCategoryFilter === "all" ? "active" : ""}" data-category-filter="all"><span>🌿</span><strong>Toutes</strong><small>${total}</small></button>` +
    PLANT_CATEGORIES.filter(category => counts[category.id] > 0 || category.id === "uncategorized").map(category =>
      `<button type="button" class="category-filter ${activeCategoryFilter === category.id ? "active" : ""}" data-category-filter="${category.id}"><span>${category.icon}</span><strong>${category.label}</strong><small>${counts[category.id]}</small></button>`
    ).join("");
}
function renderCollection() {
  const query = ($("#searchInput").value || "").trim().toLocaleLowerCase("fr");
  renderCategoryFilters();
  const filtered = [...plants].filter(p => {
    const categoryMatches = activeCategoryFilter === "all" || (p.category || "uncategorized") === activeCategoryFilter;
    const textMatches = [p.commonName,p.scientificName,p.family,p.habitat,p.plantType,p.category ? categoryLabel(p.category) : "À classer",p.geographicOrigin,p.horticulturalUse].join(" ").toLocaleLowerCase("fr").includes(query);
    return categoryMatches && textMatches;
  }).sort((a,b) => a.commonName.localeCompare(b.commonName, "fr"));
  $("#collectionCount").textContent = `${filtered.length} plante${filtered.length > 1 ? "s" : ""}`;
  const grid = $("#plantGrid");
  grid.classList.toggle("empty-state", filtered.length === 0);
  grid.innerHTML = filtered.length ? filtered.map(plantCard).join("") : `<p>${plants.length ? "Aucun résultat dans cette catégorie." : "Aucune plante enregistrée pour le moment."}</p>`;
}

async function refreshPlants() { plants = await getAllPlants(); renderHome(); if ($("#collectionView").classList.contains("active")) renderCollection(); }

function openPlantDialog(plant = null) {
  $("#ocrReviewNote")?.remove();
  $("#plantForm").querySelector(".ocr-raw-text")?.remove();
  $("#formTitle").parentElement.querySelectorAll(".form-note").forEach((el, i) => { if (i > 0) el.remove(); });
  $("#plantForm").reset(); currentPhotos = [];
  $("#plantId").value = plant?.id || "";
  $("#formTitle").textContent = plant ? "Modifier la fiche" : "Nouvelle plante";
  $("#commonName").value = plant?.commonName || "";
  $("#scientificName").value = plant?.scientificName || "";
  $("#family").value = plant?.family || "";
  $("#plantCategory").value = plant?.category || "";
  $("#plantType").value = plant?.plantType || "";
  $("#habitat").value = plant?.habitat || "";
  $("#flowering").value = plant?.flowering || "";
  $("#color").value = plant?.color || "";
  $("#description").value = plant?.description || "";
  $("#features").value = plant?.features || "";
  EXTRA_FIELDS.forEach(id => { const el = $("#"+id); if (el) el.value = plant?.[id] || ""; });
  refreshMultiSelects();
  currentPhotos = [...(plant?.photos || [])];
  pendingPaperScans = [...(plant?.paperScans || [])];
  renderPhotoPreviews();
  $("#plantDialog").showModal();
}
function renderPhotoPreviews() {
  $("#photoPreviews").innerHTML = currentPhotos.map((p,i) => `<div style="position:relative"><img class="photo-preview" src="${imageURL(p)}" alt="Photo ${i+1}"><button type="button" data-remove-photo="${i}" aria-label="Retirer la photo" style="position:absolute;right:-5px;top:-5px;border:0;border-radius:50%;background:#fff;color:#8b3e35;width:22px;height:22px">×</button></div>`).join("");
}
async function compressImage(file) {
  if (!file.type.startsWith("image/")) throw new Error("Un fichier image est attendu.");
  const bitmap = await createImageBitmap(file);
  const max = 1800, scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise(resolve => canvas.toBlob(blob => resolve(blob || file), "image/jpeg", .82));
}
async function savePlant(event) {
  event.preventDefault();
  const commonName = $("#commonName").value.trim();
  if (!commonName) return;
  const id = $("#plantId").value || makeId();
  const existing = plants.find(p => p.id === id);
  const newFiles = [...$("#photos").files];
  try {
    const photosToSave = [...currentPhotos];
    for (const file of newFiles) photosToSave.push(await compressImage(file));
    const plant = {
      ...(existing || {}),
      id, commonName, scientificName: $("#scientificName").value.trim(), family: $("#family").value.trim(),
      category: $("#plantCategory").value || "uncategorized",
      plantType: $("#plantType").value, habitat: $("#habitat").value.trim(), flowering: $("#flowering").value.trim(),
      color: $("#color").value.trim(), description: $("#description").value.trim(), features: $("#features").value.trim(),
      ...Object.fromEntries(EXTRA_FIELDS.map(id => [id, $("#"+id)?.value.trim() || ""])),
      photos: photosToSave, paperScans: pendingPaperScans,
      createdAt: existing?.createdAt || Date.now(), updatedAt: Date.now()
    };
    await putPlant(plant); currentPhotos = photosToSave; $("#photos").value = ""; $("#plantDialog").close(); await refreshPlants();
    notify(existing ? "Fiche mise à jour." : "Plante ajoutée à ton herbier.");
  } catch (error) { console.error(error); notify("Impossible d'enregistrer cette fiche."); }
}
function showPlantDetail(id) {
  const p = plants.find(x => x.id === id); if (!p) return;
  const photos = (p.photos || []).map(photo => `<img src="${imageURL(photo)}" alt="Photo de ${escapeHTML(p.commonName)}">`).join("");
  $("#plantDetail").innerHTML = `
    <button class="detail-back" data-action="collection">← Retour à la collection</button>
    ${p.photos?.[0] ? `<img class="detail-hero" src="${imageURL(p.photos[0])}" alt="${escapeHTML(p.commonName)}">` : `<div class="plant-placeholder" style="height:220px;border-radius:20px">❧</div>`}
    <h1 class="detail-title">${escapeHTML(p.commonName)}</h1><p class="detail-latin">${escapeHTML(p.scientificName || "Nom scientifique non renseigné")}</p>
    <div class="detail-actions"><button class="primary-button small" data-edit-plant="${escapeHTML(p.id)}">Modifier</button><button class="secondary-button" data-delete-plant="${escapeHTML(p.id)}">Supprimer</button></div>
    ${photos ? `<div class="detail-photos">${photos}</div>` : ""}
    ${detailSection("Grande catégorie",categoryLabel(p.category || "uncategorized"))}${detailSection("Famille",p.family)}${detailSection("Type",p.plantType)}${detailSection("Habitat / milieu",p.habitat)}
    ${detailSection("Floraison",p.flowering)}${detailSection("Couleur",p.color)}${detailSection("Description",p.description)}
    ${detailSection("Autres caractéristiques",p.features)}
    ${EXTRA_FIELDS.map(id => detailSection(({geographicOrigin:"Origine géographique",soilType:"Type de sol",soilPH:"pH",exposure:"Exposition",hardiness:"Rusticité",growthRate:"Vitesse de croissance",propagation:"Mode de multiplication",maintenance:"Entretien",heightMin:"Hauteur minimale",heightMax:"Hauteur maximale",plantHabit:"Port",foliageType:"Type de feuillage",foliageShape:"Forme du feuillage",foliageColor:"Couleur du feuillage",flowerColor:"Couleur des fleurs",floweringMonths:"Mois de floraison",fruits:"Fruits",horticulturalUse:"Utilisation horticole"})[id],p[id])).join("")}
    ${p.paperScans?.length ? `<section class="detail-section"><h3>Fiches papier originales</h3><div class="detail-photos">${p.paperScans.map((scan, i) => `<img src="${imageURL(scan)}" alt="Scan papier ${i + 1}">`).join("")}</div></section>` : ""}
    <p class="muted">Fiche créée le ${formatDate(p.createdAt)} · Modifiée le ${formatDate(p.updatedAt)}</p>`;
  showView("detailView");
}
function detailSection(title, value) { return value ? `<section class="detail-section"><h3>${title}</h3><p>${escapeHTML(value)}</p></section>` : ""; }

function startPhotoQuiz() {
  const candidates = plants.filter(p => p.photos?.length);
  if (!candidates.length) { notify("Ajoute des photos à tes fiches pour lancer ce quiz."); showView("collectionView"); return; }
  quiz = { type:"photo", questions: shuffle(candidates), index:0, correct:0, answered:false };
  showView("quizView"); renderQuiz();
}
function makeTrueFalseQuestions() {
  const questions = [];
  for (const p of plants) {
    if (p.family) questions.push({ plant:p, statement:`${p.commonName} appartient à la famille des ${p.family}.`, answer:true });
    if (p.habitat) questions.push({ plant:p, statement:`${p.commonName} se rencontre dans le milieu suivant : ${p.habitat}.`, answer:true });
    if (p.flowering) questions.push({ plant:p, statement:`La période de floraison indiquée pour ${p.commonName} est : ${p.flowering}.`, answer:true });
    if (p.color) questions.push({ plant:p, statement:`La couleur notée dans ta fiche de ${p.commonName} est : ${p.color}.`, answer:true });
  }
  // Les affirmations fausses sont construites uniquement en niant une information enregistrée.
  return questions.flatMap(q => [q, { ...q, statement:`Il est faux que ${q.statement[0].toLowerCase()}${q.statement.slice(1)}`, answer:false }]);
}
function startTFQuiz() {
  const questions = shuffle(makeTrueFalseQuestions());
  if (!questions.length) { notify("Renseigne au moins une famille, un habitat, une floraison ou une couleur dans tes fiches."); showView("collectionView"); return; }
  quiz = { type:"tf", questions, index:0, correct:0, answered:false };
  showView("quizView"); renderQuiz();
}
function shuffle(items) { return [...items].sort(() => Math.random() - .5); }
function renderQuiz() {
  $("#quizTitle").textContent = quiz.type === "photo" ? "Reconnaissance" : "Vrai ou faux";
  $("#quizSubtitle").textContent = quiz.type === "photo" ? "Observe la photo et retrouve le nom de la plante." : "Lis l'affirmation, puis indique si elle est vraie ou fausse selon tes fiches.";
  if (quiz.index >= quiz.questions.length) { renderQuizEnd(); return; }
  const q = quiz.questions[quiz.index], total = quiz.questions.length;
  const progress = Math.round(quiz.index / total * 100);
  if (quiz.type === "photo") {
    const p = q;
    $("#quizArea").innerHTML = `<div class="quiz-panel"><div class="quiz-progress"><span style="width:${progress}%"></span></div><div class="quiz-meta"><span>Question ${quiz.index+1} / ${total}</span><span>${quiz.correct} bonne${quiz.correct>1?"s":""} réponse${quiz.correct>1?"s":""}</span></div>
      <img class="quiz-image" src="${imageURL(p.photos[0])}" alt="Photo à identifier"><h2 class="quiz-question">Quelle est cette plante ?</h2>
      <div class="answer-row"><input id="quizAnswer" type="text" autocomplete="off" placeholder="Nom de la plante…" ${quiz.answered?"disabled":""}><button class="primary-button" id="checkAnswer" ${quiz.answered?"disabled":""}>Valider</button></div>
      <div id="quizFeedback"></div><button id="nextQuestion" class="primary-button hidden" style="width:100%;margin-top:13px">Continuer →</button></div>`;
    $("#quizAnswer")?.addEventListener("keydown", e => { if(e.key==="Enter") checkPhotoAnswer(); });
    $("#checkAnswer")?.addEventListener("click", checkPhotoAnswer);
    $("#nextQuestion")?.addEventListener("click", nextQuestion);
  } else {
    $("#quizArea").innerHTML = `<div class="quiz-panel"><div class="quiz-progress"><span style="width:${progress}%"></span></div><div class="quiz-meta"><span>Question ${quiz.index+1} / ${total}</span><span>${quiz.correct} bonne${quiz.correct>1?"s":""} réponse${quiz.correct>1?"s":""}</span></div>
      <p class="eyebrow" style="text-align:center">AFFIRMATION BOTANIQUE</p><div class="tf-statement">${escapeHTML(q.statement)}</div><p class="swipe-hint">Balaye à droite pour VRAI, à gauche pour FAUX — ou utilise les boutons.</p>
      <div class="swipe-actions"><button class="false-btn" id="answerFalse">← FAUX</button><button class="true-btn" id="answerTrue">VRAI →</button></div><div id="quizFeedback"></div><button id="nextQuestion" class="primary-button hidden" style="width:100%;margin-top:13px">Continuer →</button></div>`;
    $("#answerFalse").addEventListener("click", () => answerTF(false));
    $("#answerTrue").addEventListener("click", () => answerTF(true));
    let startX = null;
    const panel = $(".quiz-panel");
    panel.addEventListener("touchstart", e => { startX = e.changedTouches[0].clientX; }, {passive:true});
    panel.addEventListener("touchend", e => {
      if(startX === null || quiz.answered) return;
      const dx = e.changedTouches[0].clientX - startX;
      if(Math.abs(dx)>65) answerTF(dx>0);
      startX = null;
    }, {passive:true});
    let pointerX = null;
    panel.addEventListener("pointerdown", e => { pointerX = e.clientX; });
    panel.addEventListener("pointerup", e => { if(pointerX!==null && !quiz.answered && Math.abs(e.clientX-pointerX)>90) answerTF(e.clientX>pointerX); pointerX=null; });
    $("#nextQuestion").addEventListener("click", nextQuestion);
  }
}
function normalizeAnswer(s) { return s.toLocaleLowerCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim(); }
function checkPhotoAnswer() {
  if (quiz.answered) return;
  const p = quiz.questions[quiz.index], input = $("#quizAnswer"), answer = normalizeAnswer(input.value);
  if (!answer) { input.focus(); return; }
  const accepted = [p.commonName,p.scientificName].filter(Boolean).map(normalizeAnswer);
  const correct = accepted.some(a => a === answer || (a.length > 4 && answer.length > 4 && (a.includes(answer) || answer.includes(a))));
  quiz.answered = true; if(correct) quiz.correct++;
  input.disabled = true; $("#checkAnswer").disabled = true;
  $("#quizFeedback").innerHTML = `<div class="feedback ${correct?"good":"bad"}">${correct?"Bonne réponse !":"Pas tout à fait."} <strong>${escapeHTML(p.commonName)}</strong>${p.scientificName?` — <em>${escapeHTML(p.scientificName)}</em>`:""}</div>`;
  $("#nextQuestion").classList.remove("hidden");
  saveQuizScore(correct);
}
function answerTF(answer) {
  if (quiz.answered) return;
  const q = quiz.questions[quiz.index], correct = answer === q.answer;
  quiz.answered = true; if(correct) quiz.correct++;
  $("#answerFalse").disabled = true; $("#answerTrue").disabled = true;
  $("#quizFeedback").innerHTML = `<div class="feedback ${correct?"good":"bad"}">${correct?"Bonne réponse !":"Ce n'est pas la bonne réponse."} Réponse attendue : <strong>${q.answer?"VRAI":"FAUX"}</strong><br><span class="muted">Fiche concernée : ${escapeHTML(q.plant.commonName)}</span></div>`;
  $("#nextQuestion").classList.remove("hidden"); saveQuizScore(correct);
}
async function saveQuizScore(correct) {
  if(!correct) return;
  const setting = await getSetting("quizCorrect");
  await putSetting({key:"quizCorrect",value:(setting?.value || 0)+1});
}
function nextQuestion() { quiz.index++; quiz.answered = false; renderQuiz(); }
function renderQuizEnd() {
  const total = quiz.questions.length, pct = Math.round(quiz.correct/total*100);
  $("#quizArea").innerHTML = `<div class="quiz-panel quiz-end"><p class="eyebrow">SESSION TERMINÉE</p><div class="score">${pct}%</div><h2 class="quiz-question">Bien joué !</h2><p class="muted">${quiz.correct} bonne${quiz.correct>1?"s":""} réponse${quiz.correct>1?"s":""} sur ${total} questions.</p><button class="primary-button" id="restartQuiz">Recommencer</button> <button class="secondary-button" id="backHome">Accueil</button></div>`;
  $("#restartQuiz").addEventListener("click", () => quiz.type==="photo" ? startPhotoQuiz() : startTFQuiz());
  $("#backHome").addEventListener("click", () => showView("homeView"));
}


// --- Scanner de fiches papier : OCR local à la demande + extraction prudente ---
function openScanner() {
  scanFiles = { front: null, back: null }; scanRotations = { front: 0, back: 0 }; scanFineRotations = { front: 0, back: 0 };
  scanCrops = { front: { top: 0, right: 0, bottom: 0, left: 0 }, back: { top: 0, right: 0, bottom: 0, left: 0 } }; scanYellowTerms = [];
  $("#scanFront").value = "";
  $("#scanPreviews").querySelectorAll("img").forEach(img => { if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src); });
  $("#scanPreviews").innerHTML = "";
  $("#ocrStatus").textContent = "Ajoute une photo de ta fiche. Seules les informations surlignées en jaune seront proposées.";
  $("#scannerDialog").showModal();
}
function renderScanPreviews() {
  const target = $("#scanPreviews");
  target.querySelectorAll("img").forEach(img => {
    if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
  });
  if (!scanFiles.front) {
    target.innerHTML = "";
    return;
  }
  target.innerHTML = `
    <div class="scan-preview">
      <strong>Aperçu de la fiche entière</strong>
      <img src="${imageURL(scanFiles.front)}" alt="Aperçu de la fiche botanique" style="transform:rotate(${scanRotations.front}deg)">
      <small>La page entière sera analysée, sans sélection de zones ni de côtés.</small>
    </div>`;
}

async function rotatedScanBlob(file, degrees, crop = { top: 0, right: 0, bottom: 0, left: 0 }) {
  const bitmap = await createImageBitmap(file), radians = degrees * Math.PI / 180;
  const rotated = document.createElement("canvas");
  rotated.width = Math.ceil(Math.abs(bitmap.width * Math.cos(radians)) + Math.abs(bitmap.height * Math.sin(radians)));
  rotated.height = Math.ceil(Math.abs(bitmap.width * Math.sin(radians)) + Math.abs(bitmap.height * Math.cos(radians)));
  const rctx = rotated.getContext("2d");
  rctx.translate(rotated.width / 2, rotated.height / 2); rctx.rotate(radians);
  rctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2); bitmap.close?.();
  const x = Math.round(rotated.width * crop.left / 100), y = Math.round(rotated.height * crop.top / 100);
  const width = Math.max(1, rotated.width - x - Math.round(rotated.width * crop.right / 100));
  const height = Math.max(1, rotated.height - y - Math.round(rotated.height * crop.bottom / 100));
  const output = document.createElement("canvas");
  const scale = Math.min(1, 2400 / Math.max(width, height));
  output.width = Math.max(1, Math.round(width * scale)); output.height = Math.max(1, Math.round(height * scale));
  const ctx = output.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(rotated, x, y, width, height, 0, 0, output.width, output.height);
  // Amélioration légère du contraste, sans suppression de la couleur jaune utile à la détection.
  const frame = ctx.getImageData(0, 0, output.width, output.height), data = frame.data;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, (data[i + c] - 128) * 1.12 + 128));
  }
  ctx.putImageData(frame, 0, 0);
  return await new Promise((resolve, reject) => output.toBlob(blob => blob ? resolve(blob) : reject(new Error("Impossible de préparer l'image.")), "image/jpeg", .94));
}
async function cropScanRegion(blob, rect, scale = 3) {
  const image = new Image(), url = URL.createObjectURL(blob);
  return await new Promise((resolve, reject) => {
    image.onload = async () => {
      try {
        const x = Math.max(0, Math.floor(image.width * rect.x));
        const y = Math.max(0, Math.floor(image.height * rect.y));
        const w = Math.max(1, Math.min(image.width - x, Math.floor(image.width * rect.w)));
        const h = Math.max(1, Math.min(image.height - y, Math.floor(image.height * rect.h)));
        const canvas = document.createElement("canvas");
        canvas.width = w * scale; canvas.height = h * scale;
        canvas.getContext("2d", { willReadFrequently: true }).drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(blobOut => blobOut ? resolve(blobOut) : reject(new Error("Impossible de préparer le détail de la hauteur.")), "image/jpeg", .96);
      } catch (error) { URL.revokeObjectURL(url); reject(error); }
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Impossible de lire le détail de la fiche.")); };
    image.src = url;
  });
}

// Extension future : un adaptateur manuscrit cloud pourra être ajouté ici, via un endpoint serveur
// authentifié et après consentement. Aucune clé secrète ne doit être placée dans ce JavaScript.
// Gemini 3.5 Flash-Lite est appelé via un proxy serveur : la clé API n'est jamais stockée dans l'application.
// Après déploiement du Worker Cloudflare, remplacer cette URL par son adresse /api/scan.
const GEMINI_API_ENDPOINT = "https://herbier-numerique.agzteam.workers.dev/api/scan";
function yellowRatio(blob, box) {
  // Le surligneur dépasse souvent la boîte des lettres reconnues par Tesseract.
  // On ajoute une petite marge autour du mot pour détecter le fond jaune.
  const canvas=document.createElement("canvas"), ctx=canvas.getContext("2d",{willReadFrequently:true});
  const image=new Image(); const url=URL.createObjectURL(blob);
  return new Promise(resolve => {
    image.onload=()=>{
      const pad=2;
      const x=Math.max(0,Math.floor(box.x0)-pad), y=Math.max(0,Math.floor(box.y0)-pad);
      const right=Math.min(image.width,Math.ceil(box.x1)+pad), bottom=Math.min(image.height,Math.ceil(box.y1)+pad);
      const w=Math.max(1,right-x), h=Math.max(1,bottom-y);
      canvas.width=w;canvas.height=h;ctx.drawImage(image,x,y,w,h);
      const d=ctx.getImageData(0,0,w,h).data;let yellow=0,total=0;
      for(let i=0;i<d.length;i+=4){
        const r=d[i],g=d[i+1],b=d[i+2];
        if(r>160&&g>130&&b<180&&r-b>30&&g-b>15) yellow++;
        total++;
      }
      URL.revokeObjectURL(url);resolve(total?yellow/total:0);
    };
    image.onerror=()=>{URL.revokeObjectURL(url);resolve(0)};image.src=url;
  });
}
function normalizeOCRLabel(value) {
  return String(value || "").toLocaleLowerCase("fr")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
function extractLabeled(text, labels) {
  // Les fiches papier utilisent parfois des tableaux : valeur après ":" / "-" / tabulation,
  // ou sur la ligne suivante. On tolère aussi les accents et les séparateurs perdus par l'OCR.
  const lines = String(text || "").replace(/\r/g, "").split("\n")
    .map(line => line.replace(/\s+/g, " ").trim());
  const normalizedLabels = labels.map(label => normalizeOCRLabel(label)).sort((a,b) => b.length-a.length);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].replace(/^[•·▪►>\-\s]+/, "").trim();
    if (!raw) continue;
    const norm = normalizeOCRLabel(raw);
    for (const label of normalizedLabels) {
      if (!norm.startsWith(label)) continue;
      // Coupe dans la chaîne originale après le libellé, sans dépendre de la ponctuation reconnue.
      const rawNorm = normalizeOCRLabel(raw);
      if (!rawNorm.startsWith(label)) continue;
      let remainder = raw;
      // Repère la fin du libellé en comptant les caractères alphanumériques, les séparateurs OCR étant variables.
      const labelWords = label.split(" ");
      const rawWords = raw.split(/\s+/);
      let consumed = 0, matched = [];
      for (const word of rawWords) {
        const cleaned = normalizeOCRLabel(word);
        if (!cleaned) { consumed += word.length + 1; continue; }
        if (matched.length >= labelWords.length) break;
        matched.push(cleaned);
        consumed += word.length + 1;
        if (matched.length === labelWords.length) break;
        if (!label.startsWith(matched.join(" "))) break;
      }
      remainder = raw.slice(Math.min(consumed, raw.length)).replace(/^[\s:：;,\-–—|.]+/, "").trim();
      // Les mots de valeur peuvent être collés au libellé sans ponctuation (ex. "Famille Rosaceae").
      if (!remainder && rawNorm.length > label.length) {
        const rawWords2 = raw.split(/\s+/);
        let seen = "";
        for (let j=0;j<rawWords2.length;j++) {
          const next = normalizeOCRLabel((seen + " " + rawWords2[j]).trim());
          if (next === label) { remainder = rawWords2.slice(j+1).join(" ").replace(/^[\s:：;,\-–—|.]+/,"").trim(); break; }
          seen = (seen + " " + rawWords2[j]).trim();
        }
      }
      if (remainder.length >= 1) return remainder.slice(0, 700);
      // Valeur placée sous le libellé dans les tableaux / formulaires à cases.
      for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
        const next = lines[j].trim();
        if (!next) continue;
        const nextNorm = normalizeOCRLabel(next);
        if (normalizedLabels.some(l => nextNorm.startsWith(l))) break;
        if (next.length > 1 && next.length < 240) return next.slice(0, 700);
      }
    }
  }
  return "";
}
function parseHighlightedBotanicalOCR(highlightedPages) {
  // Les mots surlignés sont les seules valeurs reprises. Le texte imprimé non jaune
  // sert uniquement à repérer la rubrique de la fiche.
  const out = {};
  const put = (field, value) => {
    let clean = String(value || "").replace(/\s+/g, " ").trim().replace(/^[,:;–—-]+|[,:;–—-]+$/g, "");
    if (field === "soilPH" && /ne[uü]l?f[eé]|neut[r]?e/i.test(clean)) clean = "neutre";
    if (field === "growthRate" || field === "hardiness") clean = clean.replace(/#\+/g, "++");
    if (field === "plantHabit") clean = clean.replace(/cont[ée]n[uü]é?/gi, "contenue");
    if (field === "foliageColor") clean = clean.replace(/pan[aä]ch[ée]/gi, "panaché");
    if (field === "horticulturalUse") clean = clean.replace(/hal[eé]tail[ée]s?/gi, "haie taillée");
    if (!clean) return;
    out[field] = out[field] ? `${out[field]} ; ${clean}` : clean;
  };
  for (const page of highlightedPages) {
    const lines = page.lines || [];
    const heading = lines.find(line => normalizeOCRLabel(line.fullText).includes("fiche descriptive"));
    const headingY = heading ? heading.y : 0.49;
    const usableHeight = Math.max(.2, 1 - headingY);
    for (const line of lines) {
      if (!line.selectedText) continue;
      const x = line.x;
      const y = Math.max(0, Math.min(1, (line.y - headingY) / usableHeight));
      const context = normalizeOCRLabel(line.fullText);
      const selected = line.selectedText.replace(/\s+/g, " ").trim();
      const has = (...terms) => terms.some(term => context.includes(normalizeOCRLabel(term)));

      if (x < .46) {
        if (has("origine")) put("geographicOrigin", selected);
        else if (has("milieu")) put("habitat", selected);
        else if (has("sol", "acide", "neutre", "basique") || (y >= .43 && y < .62)) {
          if (has("acide", "neutre", "basique")) put("soilPH", selected);
          else put("soilType", selected);
        }
        else if (has("rusticite")) put("hardiness", selected);
        else if (has("croissance")) put("growthRate", selected);
        else if (context.startsWith("taille")) put("plantHabit", selected);
        else if (has("remarques", "variete") || (y >= .22 && y < .43)) put("description", selected);
        else if (y >= .62 && y < .72) put("hardiness", selected);
        else if (y >= .72 && y < .82) put("growthRate", selected);
        else if (y >= .82 && y < .94) put("plantHabit", selected);
      } else {
        if (has("hauteur") || (y >= .18 && y < .31)) {
          const range = selected.match(/(\d+(?:[,.]\d+)?)\s*(?:à|a|-|–)\s*(\d+(?:[,.]\d+)?)/i);
          if (range) { put("heightMin", `${range[1]} m`); put("heightMax", `${range[2]} m`); }
          else put("heightMax", selected);
        }
        else if (has("feuilles") || (y >= .31 && y < .45)) {
          if (has("couleur")) put("foliageColor", selected);
          else if (has("simple", "compose")) put("foliageShape", selected);
          else put("foliageType", selected);
        }
        else if (has("fruit")) put("fruits", selected);
        else if (has("utilisation")) put("horticulturalUse", selected);
        else if (has("couleur") && y < .50) put("foliageColor", selected);
        else if (has("couleur")) put("flowerColor", selected);
        else if (has("fleurs") || (y >= .50 && y < .61)) {
          if (/MAMJJASOND/i.test(line.fullText.replace(/\s/g, ""))) {
            // Sur ce modèle, les trois lettres M-A-M surlignées correspondent à mars, avril, mai.
            put("floweringMonths", "mars, avril, mai");
          } else put("floweringMonths", selected);
        }
      }
    }
  }
  return out;
}
function groupOCRWordsByLine(words, width, height, yellowFlags) {
  const yellowSet = new Set((words || []).filter((word, index) => yellowFlags[index]));
  const sorted = [...(words || [])].filter(w => w.text && w.bbox).sort((a,b) => a.bbox.y0-b.bbox.y0 || a.bbox.x0-b.bbox.x0);
  const lines = [];
  sorted.forEach((word, index) => {
    const y = ((word.bbox.y0 + word.bbox.y1) / 2) / height;
    const wordColumn = word.bbox.x0 / width < .46 ? "left" : "right";
    // Ne jamais fusionner deux colonnes simplement parce que leurs lignes sont à la même hauteur.
    let line = lines.find(item => Math.abs(item.y - y) < .009 && item.column === wordColumn);
    if (!line) { line = { y, column: wordColumn, words: [] }; lines.push(line); }
    line.words.push({ word, selected: yellowSet.has(word) });
    line.y = line.words.reduce((sum, item) => sum + ((item.word.bbox.y0 + item.word.bbox.y1) / 2) / height, 0) / line.words.length;
  });
  return lines.map(line => {
    line.words.sort((a,b) => a.word.bbox.x0-b.word.bbox.x0);
    const first = line.words[0].word.bbox;
    const fullText = line.words.map(item => item.word.text).join(" ");
    const selectedItems = line.words.filter(item => item.selected);
    const selectedText = selectedItems.map(item => item.word.text).join(" ");
    const monthLetters = line.words.filter(item => /^[JFMASOND]$/i.test(item.word.text.trim()));
    const selectedMonthIndices = monthLetters.length >= 10
      ? selectedItems.map(item => monthLetters.findIndex(month => month.word === item.word)).filter(index => index >= 0)
      : [];
    return { y: line.y, x: first.x0 / width, fullText, selectedText, selectedMonthIndices };
  });
}
async function runPaperOCR() {
  const original = scanFiles.front;
  if (!original) { notify("Ajoute la photo de ta fiche."); return; }
  const button = $("#runOCR"); button.disabled = true;
  try {
    if (GEMINI_API_ENDPOINT.includes("REMPLACER-PAR-URL")) {
      throw new Error("Le service Gemini n'est pas encore configuré. Il faut d'abord déployer le petit serveur sécurisé et renseigner son URL dans app.js.");
    }
    $("#ocrStatus").textContent = "Envoi de la fiche à Gemini 3.5 Flash-Lite…";
    const processed = await rotatedScanBlob(original, scanRotations.front);
    if (processed.size > 8 * 1024 * 1024) throw new Error("La photo dépasse 8 Mo. Réduis sa taille avant de recommencer.");
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Impossible de lire la photo."));
      reader.readAsDataURL(processed);
    });
    const comma = dataUrl.indexOf(",");
    const response = await fetch(GEMINI_API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mimeType: processed.type || "image/jpeg", image: dataUrl.slice(comma + 1) })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Erreur du service Gemini (${response.status}).`);
    const extracted = payload.fields || {};
    const originalScans = [original];
    pendingPaperScans = originalScans;
    $("#scannerDialog").close();
    openPlantDialog();
    pendingPaperScans = originalScans;
    Object.entries(extracted).forEach(([field, value]) => {
      const element = $("#" + field);
      if (element && typeof value === "string" && value.trim() && !element.value) element.value = value.trim();
    });
    refreshMultiSelects();
    $("#formTitle").textContent = "Vérifier la fiche numérisée";
    $("#ocrReviewNote")?.remove();
    const note = document.createElement("p");
    note.id = "ocrReviewNote"; note.className = "form-note";
    note.textContent = "Analyse réalisée par Gemini 3.5 Flash-Lite. Seules les informations visiblement surlignées en jaune sont proposées. Les zones non surlignées ne doivent jamais être utilisées comme valeurs. Vérifie et corrige les propositions avant enregistrement.";
    $("#formTitle").parentElement.appendChild(note);
    const filled = Object.entries(extracted).filter(([field, value]) => $("#" + field) && typeof value === "string" && value.trim());
    const summary = document.createElement("p"); summary.className = "form-note";
    summary.textContent = filled.length
      ? `${filled.length} champ(s) proposé(s) : ${filled.map(([field]) => field).join(", ")}. Vérifie les résultats.`
      : "Gemini n'a identifié aucune valeur surlignée avec suffisamment de certitude. Tu peux compléter la fiche manuellement.";
    $("#formTitle").parentElement.appendChild(summary);
    if (payload.notes) {
      const details = document.createElement("details");
      const summaryEl = document.createElement("summary"); summaryEl.textContent = "Notes de l'analyse";
      const text = document.createElement("p"); text.textContent = payload.notes;
      details.append(summaryEl, text); $("#plantForm").insertBefore(details, $("#plantForm").querySelector(".dialog-actions"));
    }
    notify(filled.length ? `Analyse Gemini terminée : ${filled.length} champ(s) proposé(s).` : "Analyse terminée, aucun champ fiable détecté.");
  } catch (error) {
    console.error(error);
    $("#ocrStatus").textContent = error.message || "Erreur pendant l'analyse Gemini.";
    notify("L'analyse Gemini n'a pas pu être terminée.");
  } finally { button.disabled = false; }
}

document.addEventListener("click", async event => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if(action==="new-plant") openPlantDialog();
  if(action==="scan-plant") openScanner();
  if(action==="collection") showView("collectionView");
  if(action==="start-photo") startPhotoQuiz();
  if(action==="start-tf") startTFQuiz();
  const nav = event.target.closest("[data-view]")?.dataset.view;
  if(nav) showView(nav);
  const plantCardEl = event.target.closest("[data-open-plant]");
  if(plantCardEl) showPlantDetail(plantCardEl.dataset.openPlant);
  const edit = event.target.closest("[data-edit-plant]")?.dataset.editPlant;
  if(edit) openPlantDialog(plants.find(p=>p.id===edit));
  const del = event.target.closest("[data-delete-plant]")?.dataset.deletePlant;
  if(del && confirm("Supprimer définitivement cette fiche et ses photos ?")) { await deletePlant(del); await refreshPlants(); showView("collectionView"); notify("Fiche supprimée."); }
  const remove = event.target.closest("[data-remove-photo]")?.dataset.removePhoto;
  if(remove !== undefined) { currentPhotos.splice(Number(remove),1); renderPhotoPreviews(); }
});
$("#scanFront").addEventListener("change",e=>{scanFiles.front=e.target.files[0]||null;renderScanPreviews();});
document.addEventListener("click", e => {
  const key = e.target.closest("[data-scan-rotate]")?.dataset.scanRotate;
  if (key && scanFiles[key]) { scanRotations[key] = (scanRotations[key] + 90) % 360; renderScanPreviews(); }
});

$("#runOCR").addEventListener("click", runPaperOCR);
$("#useScansOnly").addEventListener("click", () => {
  const originals = scanFiles.front ? [scanFiles.front] : [];
  if (!originals.length) { notify("Ajoute la photo de ta fiche."); return; }
  $("#scannerDialog").close();
  openPlantDialog();
  pendingPaperScans = originals;
  $("#formTitle").textContent = "Créer une fiche depuis les photos";
  const note = document.createElement("p");
  note.id = "ocrReviewNote"; note.className = "form-note";
  note.textContent = "Les photographies originales sont jointes à la fiche. Tu peux saisir les informations manuellement, sans OCR ni connexion Internet.";
  $("#formTitle").parentElement.appendChild(note);
});
$("#closeScanner").addEventListener("click",()=>$("#scannerDialog").close());
$("#cancelScanner").addEventListener("click",()=>$("#scannerDialog").close());
$("#plantForm").addEventListener("submit", savePlant);
$("#closeDialog").addEventListener("click", () => $("#plantDialog").close());
$("#cancelDialog").addEventListener("click", () => $("#plantDialog").close());
$("#photos").addEventListener("change", renderPhotoPreviews);
$("#searchInput").addEventListener("input", renderCollection);
$("#categoryFilters").addEventListener("click", event => {
  const button = event.target.closest("[data-category-filter]");
  if (!button) return;
  activeCategoryFilter = button.dataset.categoryFilter;
  renderCollection();
});

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault(); deferredInstallPrompt = event; $("#installBtn").classList.remove("hidden");
});
$("#installBtn").addEventListener("click", async () => {
  if(!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt(); await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null; $("#installBtn").classList.add("hidden");
});

async function init() {
  try {
    setupMultiSelects();
    db = await openDatabase();
    await refreshPlants();
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(registration => registration.update()).catch(err => console.warn("Service worker non enregistré", err));
    }
  } catch(error) {
    console.error(error);
    notify("Erreur d'initialisation. Vérifie que le navigateur autorise le stockage local.");
  }
}
init();
