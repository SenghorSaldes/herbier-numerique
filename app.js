const DB_NAME = "herbarium-db";
const DB_VERSION = 2;
let db;
let plants = [];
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
    ${plant.family ? `<span class="family-tag">${escapeHTML(plant.family)}</span>` : ""}</div></article>`;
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
function renderCollection() {
  const query = ($("#searchInput").value || "").trim().toLocaleLowerCase("fr");
  const filtered = [...plants].filter(p => [p.commonName,p.scientificName,p.family,p.habitat,p.plantType,p.geographicOrigin,p.horticulturalUse].join(" ").toLocaleLowerCase("fr").includes(query))
    .sort((a,b) => a.commonName.localeCompare(b.commonName, "fr"));
  $("#collectionCount").textContent = `${filtered.length} plante${filtered.length > 1 ? "s" : ""}`;
  const grid = $("#plantGrid");
  grid.classList.toggle("empty-state", filtered.length === 0);
  grid.innerHTML = filtered.length ? filtered.map(plantCard).join("") : `<p>${plants.length ? "Aucun résultat pour cette recherche." : "Aucune plante enregistrée pour le moment."}</p>`;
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
  $("#plantType").value = plant?.plantType || "";
  $("#habitat").value = plant?.habitat || "";
  $("#flowering").value = plant?.flowering || "";
  $("#color").value = plant?.color || "";
  $("#description").value = plant?.description || "";
  $("#features").value = plant?.features || "";
  EXTRA_FIELDS.forEach(id => { const el = $("#"+id); if (el) el.value = plant?.[id] || ""; });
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
    ${detailSection("Famille",p.family)}${detailSection("Type",p.plantType)}${detailSection("Habitat / milieu",p.habitat)}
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
  $("#scanFront").value = ""; $("#scanBack").value = "";
  $("#scanPreviews").querySelectorAll("img").forEach(img => { if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src); });
  $("#scanPreviews").innerHTML = "";
  $("#ocrStatus").textContent = "Ajoute une ou deux photographies. L'analyse ne remplit que les champs reconnus sans ambiguïté.";
  $("#scannerDialog").showModal();
}
function renderScanPreviews() {
  const labels = { top: "Haut", right: "Droite", bottom: "Bas", left: "Gauche" };
  const cards = ["front", "back"].filter(k => scanFiles[k]).map(k => {
    const cropControls = Object.entries(labels).map(([edge, label]) => `
      <label class="crop-control">${label} <input type="range" min="0" max="20" step="1" value="${scanCrops[k][edge]}" data-scan-crop="${k}" data-crop-edge="${edge}"><span>${scanCrops[k][edge]}%</span></label>`).join("");
    return `<div class="scan-preview"><strong>${k === "front" ? "Fiche d'identification" : "Fiche descriptive"}</strong>
      <img src="${imageURL(scanFiles[k])}" alt="Aperçu ${k}" style="clip-path:inset(${scanCrops[k].top}% ${scanCrops[k].right}% ${scanCrops[k].bottom}% ${scanCrops[k].left}%);transform:rotate(${scanFineRotations[k]}deg)">
      <small>Rotation : ${scanRotations[k]}° + ajustement fin ${scanFineRotations[k]}°</small>
      <label class="fine-rotation">Redresser légèrement <input type="range" min="-8" max="8" step="0.5" value="${scanFineRotations[k]}" data-scan-fine-rotate="${k}"><span>${scanFineRotations[k]}°</span></label>
      <div class="crop-controls">${cropControls}</div></div>`;
  });
  // Revoke les URL temporaires précédentes pour éviter une accumulation mémoire.
  const target = $("#scanPreviews");
  target.querySelectorAll("img").forEach(img => { if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src); });
  target.innerHTML = cards.join("");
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
// Extension future : un adaptateur manuscrit cloud pourra être ajouté ici, via un endpoint serveur
// authentifié et après consentement. Aucune clé secrète ne doit être placée dans ce JavaScript.
async function loadTesseract() {
  if (window.Tesseract) return window.Tesseract;
  await new Promise((resolve,reject) => {
    const script=document.createElement("script"); script.src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
    script.onload=resolve; script.onerror=()=>reject(new Error("Impossible de charger le moteur OCR. Une connexion Internet est nécessaire au premier chargement."));
    document.head.appendChild(script);
  });
  return window.Tesseract;
}
function yellowRatio(blob, box) {
  // Mesure la proportion de pixels jaunes dans la zone du mot reconnue par Tesseract.
  const canvas=document.createElement("canvas"), ctx=canvas.getContext("2d",{willReadFrequently:true});
  const image=new Image(); const url=URL.createObjectURL(blob);
  return new Promise(resolve => {
    image.onload=()=>{
      const x=Math.max(0,Math.floor(box.x0)), y=Math.max(0,Math.floor(box.y0));
      const w=Math.max(1,Math.min(image.width-x,Math.ceil(box.x1-box.x0))), h=Math.max(1,Math.min(image.height-y,Math.ceil(box.y1-box.y0)));
      canvas.width=w;canvas.height=h;ctx.drawImage(image,x,y,w,h);
      const d=ctx.getImageData(0,0,w,h).data;let yellow=0,total=0;
      for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2];if(r>175&&g>145&&b<145&&r-b>55&&g-b>35)yellow++;total++;}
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
function parseHighlightedBotanicalOCR(highlightedLines) {
  // Cette fiche utilise le jaune comme code de sélection : aucun texte non surligné
  // n'est utilisé comme valeur. Les mots OCR non jaunes servent seulement à repérer la rubrique.
  const out = {};
  const add = (field, value) => {
    const clean = String(value || "").replace(/\s+/g, " ").trim();
    if (!clean) return;
    out[field] = out[field] ? `${out[field]} ; ${clean}` : clean;
  };
  for (const page of highlightedLines) {
    const lines = page.lines || [];
    const heading = lines.find(line => /fiche\s+descriptive/i.test(line.fullText));
    const headingY = heading ? heading.y : 0;
    const usableHeight = Math.max(.2, 1 - headingY);
    for (const line of lines) {
      if (!line.selectedText) continue;
      const x = line.x;
      const y = Math.max(0, Math.min(1, (line.y - headingY) / usableHeight));
      const context = normalizeOCRLabel(line.fullText);
      const selected = line.selectedText;
      const has = (...terms) => terms.some(term => context.includes(normalizeOCRLabel(term)));

      // Colonne gauche : origine, milieu, remarques, sol, rusticité, croissance, taille.
      if (x < .49) {
        if (has("origine") || (y >= .06 && y < .16)) add("geographicOrigin", selected);
        else if (has("milieu") || (y >= .15 && y < .23)) add("habitat", selected);
        else if (has("sol") || (y >= .48 && y < .65)) add("soilType", selected);
        else if (has("rusticite") || (y >= .68 && y < .76)) add("hardiness", selected);
        else if (has("croissance") || (y >= .75 && y < .82)) add("growthRate", selected);
        else if (has("taille") || (y >= .82 && y < .94)) add("maintenance", selected);
        else if (has("remarques") || (y >= .23 && y < .48)) add("description", selected);
      }
      // Colonne droite : hauteur, feuilles, floraison, fruits et utilisation.
      else {
        if (has("hauteur") || (y >= .06 && y < .20)) add("heightMax", selected);
        else if (has("feuilles") || (y >= .20 && y < .35)) {
          if (has("couleur")) add("foliageColor", selected);
          else if (has("compos" , "simple")) add("foliageShape", selected);
          else add("foliageType", selected);
        }
        else if (has("fleurs") || has("couleur" ) || (y >= .35 && y < .50)) {
          if (has("couleur")) add("flowerColor", selected);
          else if (line.selectedMonthIndices?.length) {
            const months = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
            add("floweringMonths", line.selectedMonthIndices.map(index => months[index]).join(", "));
          } else add("floweringMonths", selected);
        }
        else if (has("fruit") || (y >= .49 && y < .62)) add("fruits", selected);
        else if (has("utilisation") || (y >= .80 && y < .96)) add("horticulturalUse", selected);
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
    let line = lines.find(item => Math.abs(item.y - y) < .014);
    if (!line) { line = { y, words: [] }; lines.push(line); }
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
  const selected = ["front", "back"].filter(key => scanFiles[key]);
  if (!selected.length) { notify("Ajoute au moins une photographie."); return; }
  const button = $("#runOCR"); button.disabled = true;
  let worker = null;
  try {
    $("#ocrStatus").textContent = "Préparation des images et chargement du moteur OCR…";
    const T = await loadTesseract();
    worker = await T.createWorker("fra", 1, {
      logger: message => {
        if (message.status) $("#ocrStatus").textContent = `OCR : ${message.status}${message.progress ? " " + Math.round(message.progress * 100) + "%" : ""}`;
      },
      cacheMethod: "write"
    });
    const highlightedPages = [];
    const originalScans = [];
    for (const key of selected) {
      const original = scanFiles[key];
      const processed = await rotatedScanBlob(original, scanRotations[key] + scanFineRotations[key], scanCrops[key]);
      originalScans.push(original); // conserve la photo source, pas seulement la version transformée
      const result = await worker.recognize(processed);
      const bitmap = await createImageBitmap(processed);
      const words = result.data.words || [];
      const flags = [];
      for (const word of words) flags.push(!!word.text && await yellowRatio(processed, word.bbox) > .12);
      highlightedPages.push({ lines: groupOCRWordsByLine(words, bitmap.width, bitmap.height, flags) });
      bitmap.close?.();
    }
    const extracted = parseHighlightedBotanicalOCR(highlightedPages);
    pendingPaperScans = originalScans;
    await worker.terminate(); worker = null;
    $("#scannerDialog").close();
    openPlantDialog();
    pendingPaperScans = originalScans;
    Object.entries(extracted).forEach(([field, value]) => {
      const element = $("#" + field);
      if (element && !element.value) element.value = value;
    });
    $("#formTitle").textContent = "Vérifier la fiche numérisée";
    $("#ocrReviewNote")?.remove();
    const note = document.createElement("p");
    note.id = "ocrReviewNote"; note.className = "form-note";
    note.textContent = "Seules les informations détectées dans les zones jaunes sont proposées. Le texte non surligné sert uniquement à repérer les rubriques et n’est pas repris comme donnée. Vérifie les propositions avant validation.";
    $("#formTitle").parentElement.appendChild(note);
    const summary = document.createElement("p");
    summary.className = "form-note";
    summary.textContent = Object.keys(extracted).length
      ? `${Object.keys(extracted).length} champ(s) prérempli(s) : ${Object.keys(extracted).join(", ")}. Les autres champs n'ont pas été reconnus avec suffisamment de fiabilité.`
      : "Aucun champ n'a pu être associé automatiquement. Le texte reconnu est disponible ci-dessous pour t'aider à saisir les informations.";
    $("#formTitle").parentElement.appendChild(summary);
    const rawDetails = document.createElement("details");
    rawDetails.className = "ocr-raw-text";
    const rawSummary = document.createElement("summary");
    rawSummary.textContent = "Afficher le texte brut reconnu par l'OCR";
    const rawPre = document.createElement("pre");
    rawPre.textContent = combined.trim() || "Aucun texte reconnu.";
    rawPre.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;font-size:.85rem;padding:10px;background:#f4f3ee;border-radius:10px";
    rawDetails.append(rawSummary, rawPre);
    $("#plantForm").insertBefore(rawDetails, $("#plantForm").querySelector(".dialog-actions"));
    notify(Object.keys(extracted).length ? `Analyse terminée : ${Object.keys(extracted).length} champ(s) prérempli(s).` : "Analyse terminée, mais aucun champ n'a été reconnu.");

  } catch (error) {
    console.error(error);
    $("#ocrStatus").textContent = error.message || "Erreur pendant l'analyse.";
    notify("La numérisation n'a pas pu être terminée.");
  } finally {
    if (worker) await worker.terminate().catch(() => {});
    button.disabled = false;
  }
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
$("#scanBack").addEventListener("change",e=>{scanFiles.back=e.target.files[0]||null;renderScanPreviews();});
document.addEventListener("click", e => {
  const key = e.target.closest("[data-scan-rotate]")?.dataset.scanRotate;
  if (key && scanFiles[key]) { scanRotations[key] = (scanRotations[key] + 90) % 360; renderScanPreviews(); }
});
document.addEventListener("input", e => {
  const control = e.target.closest("[data-scan-crop]");
  if (!control) return;
  const key = control.dataset.scanCrop, edge = control.dataset.cropEdge;
  if (!scanCrops[key] || !["top", "right", "bottom", "left"].includes(edge)) return;
  scanCrops[key][edge] = Math.max(0, Math.min(20, Number(control.value) || 0));
  const value = control.parentElement.querySelector("span"); if (value) value.textContent = scanCrops[key][edge] + "%";
  const preview = control.closest(".scan-preview")?.querySelector("img");
  if (preview) preview.style.clipPath = `inset(${scanCrops[key].top}% ${scanCrops[key].right}% ${scanCrops[key].bottom}% ${scanCrops[key].left}%)`;
});
document.addEventListener("input", e => {
  const control = e.target.closest("[data-scan-fine-rotate]");
  if (!control) return;
  const key = control.dataset.scanFineRotate;
  scanFineRotations[key] = Number(control.value) || 0;
  const value = control.parentElement.querySelector("span"); if (value) value.textContent = scanFineRotations[key] + "°";
  const preview = control.closest(".scan-preview")?.querySelector("img");
  if (preview) preview.style.transform = `rotate(${scanFineRotations[key]}deg)`;
});
$("#runOCR").addEventListener("click", runPaperOCR);
$("#useScansOnly").addEventListener("click", () => {
  const originals = ["front", "back"].filter(key => scanFiles[key]).map(key => scanFiles[key]);
  if (!originals.length) { notify("Ajoute au moins une photographie."); return; }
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
    db = await openDatabase();
    await refreshPlants();
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("./sw.js").catch(err => console.warn("Service worker non enregistré", err));
    }
  } catch(error) {
    console.error(error);
    notify("Erreur d'initialisation. Vérifie que le navigateur autorise le stockage local.");
  }
}
init();
