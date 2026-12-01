const DB_NAME = "herbarium-db";
const DB_VERSION = 1;
let db;
let plants = [];
let currentPhotos = [];
let deferredInstallPrompt = null;
let quiz = null;
let toastTimer;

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
  const filtered = [...plants].filter(p => [p.commonName,p.scientificName,p.family,p.habitat,p.plantType].join(" ").toLocaleLowerCase("fr").includes(query))
    .sort((a,b) => a.commonName.localeCompare(b.commonName, "fr"));
  $("#collectionCount").textContent = `${filtered.length} plante${filtered.length > 1 ? "s" : ""}`;
  const grid = $("#plantGrid");
  grid.classList.toggle("empty-state", filtered.length === 0);
  grid.innerHTML = filtered.length ? filtered.map(plantCard).join("") : `<p>${plants.length ? "Aucun résultat pour cette recherche." : "Aucune plante enregistrée pour le moment."}</p>`;
}
async function refreshPlants() { plants = await getAllPlants(); renderHome(); if ($("#collectionView").classList.contains("active")) renderCollection(); }

function openPlantDialog(plant = null) {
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
  currentPhotos = [...(plant?.photos || [])];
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
    for (const file of newFiles) currentPhotos.push(await compressImage(file));
    const plant = {
      id, commonName, scientificName: $("#scientificName").value.trim(), family: $("#family").value.trim(),
      plantType: $("#plantType").value, habitat: $("#habitat").value.trim(), flowering: $("#flowering").value.trim(),
      color: $("#color").value.trim(), description: $("#description").value.trim(), features: $("#features").value.trim(),
      photos: currentPhotos, createdAt: existing?.createdAt || Date.now(), updatedAt: Date.now()
    };
    await putPlant(plant); $("#plantDialog").close(); await refreshPlants();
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

document.addEventListener("click", async event => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if(action==="new-plant") openPlantDialog();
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
