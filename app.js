const firebaseConfig = {
  apiKey: "AIzaSyBKXsh5sR-rQygU1DL1uVhNOkffTGM_TpM",
  authDomain: "i-miei-voti.firebaseapp.com",
  databaseURL: "https://i-miei-voti-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "i-miei-voti",
  storageBucket: "i-miei-voti.firebasestorage.app",
  messagingSenderId: "998747726033",
  appId: "1:998747726033:web:badbfa41c141c85d7f65f0"
};

const SUFFISSO_UTENTE = "@voti.local";
const FONT_SCALE_KEY = "i_miei_voti_font_scale";
const DEVICE_MEMBER_KEY = "i_miei_voti_device_member";
const MEMBRI_CONSENTITI = ["Mattia", "Mamma", "Papà", "Zio"];
const MEMBRO_PREDEFINITO = MEMBRI_CONSENTITI[0];

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.database();
const votiRef = db.ref("voti");
const dubbiRef = db.ref("dubbi");
const ricontattareRef = db.ref("ricontattare");
const metaRef = db.ref("metaAggiornamento");
const storicoRef = db.ref("storicoSelezioni");

let votiSalvati = {};
let dubbiSalvati = {};
let ricontattareSalvati = {};
let storicoSelezioni = {};
let filtroViePopolato = false;
let listenerAttivi = false;
let ultimoUndo = null;
let undoTimer = null;
let renderTimer = null;
let deferredPrompt = null;
let waitingWorker = null;
let swRegistration = null;
let modalitaModificaStorico = false;
let ultimaInterazioneUtente = 0;
let azioneDaConfermare = null;

const loginScreen = document.getElementById("loginScreen");
const loginForm = document.getElementById("loginForm");
const loginUsername = document.getElementById("loginUsername");
const loginPassword = document.getElementById("loginPassword");
const loginSubmitBtn = document.getElementById("loginSubmitBtn");
const loginError = document.getElementById("loginError");

const appMain = document.getElementById("appMain");
const mainListView = document.getElementById("mainListView");
const historyView = document.getElementById("historyView");
const historyNavBtn = document.getElementById("historyNavBtn");
const brandStatic = document.getElementById("brandStatic");
const backToListBtn = document.getElementById("backToListBtn");
const toggleEditHistoryBtn = document.getElementById("toggleEditHistoryBtn");
const historyListContainer = document.getElementById("historyListContainer");

const activeUserLabel = document.getElementById("activeUserLabel");
const lastSyncLabel = document.getElementById("lastSyncLabel");
const deviceMemberSelect = document.getElementById("deviceMemberSelect");
const logoutBtn = document.getElementById("logoutBtn");

const reloadPageBtn = document.getElementById("reloadPageBtn");
const fontSizeBtn = document.getElementById("fontSizeBtn");
const fontSizePopover = document.getElementById("fontSizePopover");
const fontDecreaseBtn = document.getElementById("fontDecreaseBtn");
const fontIncreaseBtn = document.getElementById("fontIncreaseBtn");
const fontResetBtn = document.getElementById("fontResetBtn");
const fontScaleValue = document.getElementById("fontScaleValue");

const updateBanner = document.getElementById("updateBanner");
const updateBannerText = document.getElementById("updateBannerText");
const reloadUpdateBtn = document.getElementById("reloadUpdateBtn");

const validiCountEl = document.getElementById("validiCount");
const percentualeVotiEl = document.getElementById("percentualeVoti");
const ricontattareCountEl = document.getElementById("ricontattareCount");
const dubbiCountEl = document.getElementById("dubbiCount");

const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearch");
const viaFilter = document.getElementById("viaFilter");
const onlyCheckedFilter = document.getElementById("onlyCheckedFilter");
const onlyCallbackFilter = document.getElementById("onlyCallbackFilter");
const onlyDoubtFilter = document.getElementById("onlyDoubtFilter");
const elencoContainer = document.getElementById("elencoContainer");

const confirmModal = document.getElementById("confirmModal");
const confirmModalTitle = document.getElementById("confirmModalTitle");
const confirmModalMessage = document.getElementById("confirmModalMessage");
const confirmCancelBtn = document.getElementById("confirmCancelBtn");
const confirmOkBtn = document.getElementById("confirmOkBtn");

const undoToast = document.getElementById("undoToast");
const undoToastText = document.getElementById("undoToastText");
const undoActionBtn = document.getElementById("undoActionBtn");

const installBanner = document.getElementById("installBanner");
const installBtn = document.getElementById("installBtn");
const iosModal = document.getElementById("iosModal");
const closeIosModal = document.getElementById("closeIosModal");

function chiediConferma(titolo, messaggio, onConfirm) {
  confirmModalTitle.textContent = titolo;
  confirmModalMessage.textContent = messaggio;
  azioneDaConfermare = onConfirm;
  confirmModal.classList.remove("hidden");
}

confirmCancelBtn.addEventListener("click", () => {
  confirmModal.classList.add("hidden");
  azioneDaConfermare = null;
});

confirmOkBtn.addEventListener("click", () => {
  const fn = azioneDaConfermare;
  confirmModal.classList.add("hidden");
  azioneDaConfermare = null;
  if (typeof fn === "function") fn();
});

function segnaInterazione() {
  ultimaInterazioneUtente = Date.now();
}

["pointerdown", "keydown", "input"].forEach((evt) => {
  document.addEventListener(evt, segnaInterazione, { passive: true });
});

function eGiaInstallata() {
  const standaloneDisplay =
    window.matchMedia &&
    (window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches);
  const iosStandalone = window.navigator.standalone === true;
  return Boolean(standaloneDisplay || iosStandalone);
}

function aggiornaStatoBannerInstallazione() {
  if (!installBanner) return;
  if (eGiaInstallata()) {
    installBanner.classList.add("hidden");
    installBanner.style.display = "none";
  } else {
    installBanner.classList.remove("hidden");
    installBanner.style.display = "";
  }
}

function normalizzaTesto(testo) {
  return String(testo || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizzaIdentificativo(valore) {
  const pulito = normalizzaTesto(valore);
  if (!pulito) return "";
  return pulito.includes("@") ? pulito : `${pulito}${SUFFISSO_UTENTE}`;
}

function formattaNomeUtenteVisibile(emailUtente) {
  if (!emailUtente) return "";
  return emailUtente.endsWith(SUFFISSO_UTENTE)
    ? emailUtente.slice(0, -SUFFISSO_UTENTE.length)
    : emailUtente;
}

function ottieniMembroDispositivo() {
  const salvato = localStorage.getItem(DEVICE_MEMBER_KEY);
  return MEMBRI_CONSENTITI.includes(salvato) ? salvato : MEMBRO_PREDEFINITO;
}

function impostaMembroDispositivo(membro) {
  const scelto = MEMBRI_CONSENTITI.includes(membro) ? membro : MEMBRO_PREDEFINITO;
  localStorage.setItem(DEVICE_MEMBER_KEY, scelto);
  deviceMemberSelect.value = scelto;
}

function nomeOperatoreCorrente() {
  const membro = ottieniMembroDispositivo();
  if (membro) return membro;
  return auth.currentUser ? formattaNomeUtenteVisibile(auth.currentUser.email) : MEMBRO_PREDEFINITO;
}

deviceMemberSelect.addEventListener("change", (e) => {
  impostaMembroDispositivo(e.target.value);
});

function apriVistaStorico() {
  if (!auth.currentUser) return;
  mainListView.classList.add("hidden");
  historyView.classList.remove("hidden");
  historyNavBtn.classList.add("active");
  renderStorico();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function apriVistaElenco() {
  historyView.classList.add("hidden");
  mainListView.classList.remove("hidden");
  historyNavBtn.classList.remove("active");
  modalitaModificaStorico = false;
  aggiornaBottoneModificaStorico();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function aggiornaBottoneModificaStorico() {
  toggleEditHistoryBtn.classList.toggle("active", modalitaModificaStorico);
  toggleEditHistoryBtn.setAttribute("aria-pressed", String(modalitaModificaStorico));
}

historyNavBtn.addEventListener("click", () => {
  const storicoVisibile = !historyView.classList.contains("hidden");
  if (storicoVisibile) {
    apriVistaElenco();
  } else {
    apriVistaStorico();
  }
});

backToListBtn.addEventListener("click", apriVistaElenco);

toggleEditHistoryBtn.addEventListener("click", () => {
  modalitaModificaStorico = !modalitaModificaStorico;
  aggiornaBottoneModificaStorico();
  renderStorico();
});

reloadPageBtn.addEventListener("click", async () => {
  reloadPageBtn.classList.add("active");
  try {
    if (swRegistration && typeof swRegistration.update === "function") {
      await swRegistration.update();
    }
  } catch {}
  if (waitingWorker) {
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  }
  window.location.reload();
});

function applicaScalaTesto(percento) {
  const clamped = Math.max(85, Math.min(130, percento));
  document.documentElement.style.fontSize = `${(16 * clamped) / 100}px`;
  fontScaleValue.textContent = `${clamped}%`;
  localStorage.setItem(FONT_SCALE_KEY, String(clamped));
}

function inizializzaScalaTesto() {
  const salvata = parseInt(localStorage.getItem(FONT_SCALE_KEY) || "100", 10);
  applicaScalaTesto(Number.isNaN(salvata) ? 100 : salvata);
}

fontSizeBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const siApre = fontSizePopover.classList.contains("hidden");
  fontSizePopover.classList.toggle("hidden", !siApre);
  fontSizeBtn.classList.toggle("active", siApre);
});

fontDecreaseBtn.addEventListener("click", () => {
  const attuale = parseInt(localStorage.getItem(FONT_SCALE_KEY) || "100", 10);
  applicaScalaTesto(attuale - 5);
});

fontIncreaseBtn.addEventListener("click", () => {
  const attuale = parseInt(localStorage.getItem(FONT_SCALE_KEY) || "100", 10);
  applicaScalaTesto(attuale + 5);
});

fontResetBtn.addEventListener("click", () => applicaScalaTesto(100));

document.addEventListener("click", (e) => {
  if (
    !fontSizePopover.classList.contains("hidden") &&
    !fontSizePopover.contains(e.target) &&
    !fontSizeBtn.contains(e.target)
  ) {
    fontSizePopover.classList.add("hidden");
    fontSizeBtn.classList.remove("active");
  }
});

function registraAggiornamento(dettaglio) {
  if (!auth.currentUser) return;
  const utente = nomeOperatoreCorrente();
  const ora = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  metaRef.set({ utente, ora, dettaglio: dettaglio || "" }).catch((err) => console.error("Errore metaRef:", err));
}

function aggiornaEtichettaSync(meta) {
  if (!meta || !meta.ora) {
    lastSyncLabel.classList.add("hidden");
    return;
  }
  const chi = meta.utente ? ` da ${meta.utente}` : "";
  const extra = meta.dettaglio ? ` (${meta.dettaglio})` : "";
  lastSyncLabel.textContent = `Ultimo aggiornamento${chi} alle ${meta.ora}${extra}`;
  lastSyncLabel.classList.remove("hidden");
}

function trovaPersonaConVia(progId) {
  if (typeof ELETTORI_DATA === "undefined") return null;
  for (const gruppo of ELETTORI_DATA) {
    const trovata = gruppo.persone.find((p) => String(p.prog) === String(progId));
    if (trovata) return { persona: trovata, via: gruppo.via };
  }
  return null;
}

function rimuoviVociPrecedentiPersona(idStr) {
  const aggiornamenti = {};
  Object.entries(storicoSelezioni || {}).forEach(([key, item]) => {
    if (item && String(item.progId) === idStr) {
      delete storicoSelezioni[key];
      aggiornamenti[key] = null;
    }
  });
  if (Object.keys(aggiornamenti).length > 0) {
    storicoRef.update(aggiornamenti).catch((err) => console.error("Errore storico update:", err));
  }
}

function aggiungiVoceStorico(progId, tipo) {
  if (!auth.currentUser) return;
  const idStr = String(progId);
  rimuoviVociPrecedentiPersona(idStr);

  const info = trovaPersonaConVia(idStr);
  const nome = info ? info.persona.nome : `#${idStr}`;
  const via = info ? info.via : "";
  const utente = nomeOperatoreCorrente();
  const ora = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const nuovoRef = storicoRef.push();
  const voce = { progId: idStr, nome, via, tipo, utente, ora, timestamp: Date.now() };
  if (nuovoRef.key) storicoSelezioni[nuovoRef.key] = voce;
  nuovoRef.set(voce).catch((err) => console.error("Errore storico push:", err));
}

function rimuoviVoceStorico(entryId, entry) {
  if (!auth.currentUser || !entry) return;
  const idStr = String(entry.progId);
  if (entry.tipo === "sicuro") {
    delete votiSalvati[idStr];
    votiRef.child(idStr).set(null);
  } else if (entry.tipo === "ricontattare") {
    delete ricontattareSalvati[idStr];
    ricontattareRef.child(idStr).set(null);
  } else if (entry.tipo === "dubbio") {
    delete dubbiSalvati[idStr];
    dubbiRef.child(idStr).set(null);
  }
  rimuoviVociPrecedentiPersona(idStr);
  delete storicoSelezioni[String(entryId)];
  storicoRef.child(String(entryId)).set(null);
  registraAggiornamento(`rimosso da storico: ${entry.nome}`);
  pianificaAggiornamentoVista();
}

function renderStorico() {
  if (!auth.currentUser) {
    historyListContainer.innerHTML = "";
    return;
  }

  const perPersona = new Map();
  Object.entries(storicoSelezioni || {}).forEach(([entryId, item]) => {
    if (!item || !["sicuro", "ricontattare", "dubbio"].includes(item.tipo)) return;
    const idStr = String(item.progId);
    let attivo = false;
    if (item.tipo === "sicuro") attivo = !!votiSalvati[idStr];
    if (item.tipo === "ricontattare") attivo = !!ricontattareSalvati[idStr];
    if (item.tipo === "dubbio") attivo = !!dubbiSalvati[idStr];
    if (!attivo) return;

    const esistente = perPersona.get(idStr);
    if (!esistente || (item.timestamp || 0) >= (esistente.item.timestamp || 0)) {
      perPersona.set(idStr, { entryId, item });
    }
  });

  const voci = Array.from(perPersona.values()).sort(
    (a, b) => (b.item.timestamp || 0) - (a.item.timestamp || 0)
  );

  historyListContainer.innerHTML = "";

  if (voci.length === 0) {
    historyListContainer.innerHTML = `<p style="text-align:center; color:#8f95b2; padding:28px;">Nessuna selezione registrata.</p>`;
    return;
  }

  voci.forEach(({ entryId, item }) => {
    const row = document.createElement("div");
    row.className = "history-item";

    let etichettaStato = "In dubbio";
    let classeTag = "dubbio";
    if (item.tipo === "sicuro") {
      etichettaStato = "Voto sicuro";
      classeTag = "sicuro";
    } else if (item.tipo === "ricontattare") {
      etichettaStato = "Da ricontattare";
      classeTag = "ricontattare";
    }

    const autoreTesto = item.utente ? `Salvato da ${item.utente}` : "Salvato";
    const partiSotto = [];
    if (item.ora) partiSotto.push(item.ora);
    if (item.via) partiSotto.push(item.via);

    row.innerHTML = `
      <div class="history-item-main">
        <div class="history-item-top">
          <span class="history-person-name">${item.nome}</span>
          <span class="history-tag ${classeTag}">${etichettaStato}</span>
          <span class="history-author-tag">${autoreTesto}</span>
        </div>
        ${partiSotto.length ? `<span class="history-meta">${partiSotto.join(" • ")}</span>` : ""}
      </div>
    `;

    if (modalitaModificaStorico) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "history-delete-btn";
      delBtn.textContent = "Elimina";
      delBtn.addEventListener("click", () => {
        chiediConferma("Elimina dallo storico", `Sei sicuro di voler rimuovere ${item.nome}?`, () => {
          rimuoviVoceStorico(entryId, item);
        });
      });
      row.appendChild(delBtn);
    }

    historyListContainer.appendChild(row);
  });
}

function mostraUndo(progId, nomePersona, statoPrecedente) {
  clearTimeout(undoTimer);
  ultimoUndo = { progId, statoPrecedente };
  undoToastText.textContent = `Spunta rimossa a ${nomePersona}`;
  undoToast.classList.remove("hidden");
  undoTimer = setTimeout(() => {
    undoToast.classList.add("hidden");
    ultimoUndo = null;
  }, 5000);
}

undoActionBtn.addEventListener("click", () => {
  if (!ultimoUndo || !auth.currentUser) return;
  const { progId, statoPrecedente } = ultimoUndo;
  const idStr = String(progId);
  clearTimeout(undoTimer);
  undoToast.classList.add("hidden");
  ultimoUndo = null;

  if (statoPrecedente) {
    votiSalvati[idStr] = true;
    delete ricontattareSalvati[idStr];
    delete dubbiSalvati[idStr];
    votiRef.child(idStr).set(true);
    ricontattareRef.child(idStr).set(null);
    dubbiRef.child(idStr).set(null);
    aggiungiVoceStorico(idStr, "sicuro");
  }
  registraAggiornamento("spunta ripristinata");
  pianificaAggiornamentoVista();
});

function toggleVoto(progId) {
  if (!auth.currentUser) return;
  const idStr = String(progId);
  const eraValido = !!votiSalvati[idStr];
  const info = trovaPersonaConVia(idStr);
  const nome = info ? info.persona.nome : `#${idStr}`;

  const msg = eraValido
    ? `Sei sicuro di voler TOGLIERE il voto valido a ${nome}?`
    : `Sei sicuro di voler segnare ${nome} come VOTO VALIDO (SÌ)?`;

  chiediConferma("Conferma voto", msg, () => {
    if (!eraValido) {
      votiSalvati[idStr] = true;
      delete dubbiSalvati[idStr];
      delete ricontattareSalvati[idStr];
      votiRef.child(idStr).set(true);
      dubbiRef.child(idStr).set(null);
      ricontattareRef.child(idStr).set(null);
      aggiungiVoceStorico(idStr, "sicuro");
    } else {
      delete votiSalvati[idStr];
      votiRef.child(idStr).set(null);
      rimuoviVociPrecedentiPersona(idStr);
    }

    registraAggiornamento(!eraValido ? `voto: ${nome}` : `rimosso: ${nome}`);
    pianificaAggiornamentoVista();
    if (eraValido) mostraUndo(idStr, nome, true);
  });
}

function toggleRicontattare(progId) {
  if (!auth.currentUser) return;
  const idStr = String(progId);
  const eraDaRicontattare = !!ricontattareSalvati[idStr];
  const info = trovaPersonaConVia(idStr);
  const nome = info ? info.persona.nome : `#${idStr}`;

  const msg = eraDaRicontattare
    ? `Sei sicuro di voler TOGLIERE "Da ricontattare" a ${nome}?`
    : `Sei sicuro di voler segnare ${nome} come DA RICONTATTARE (blu)?`;

  chiediConferma("Conferma ricontatto", msg, () => {
    if (!eraDaRicontattare) {
      ricontattareSalvati[idStr] = true;
      delete votiSalvati[idStr];
      delete dubbiSalvati[idStr];
      ricontattareRef.child(idStr).set(true);
      votiRef.child(idStr).set(null);
      dubbiRef.child(idStr).set(null);
      aggiungiVoceStorico(idStr, "ricontattare");
    } else {
      delete ricontattareSalvati[idStr];
      ricontattareRef.child(idStr).set(null);
      rimuoviVociPrecedentiPersona(idStr);
    }

    registraAggiornamento(!eraDaRicontattare ? `da ricontattare: ${nome}` : `ricontattare tolto: ${nome}`);
    pianificaAggiornamentoVista();
  });
}

function toggleDubbio(progId) {
  if (!auth.currentUser) return;
  const idStr = String(progId);
  const eraInDubbio = !!dubbiSalvati[idStr];
  const info = trovaPersonaConVia(idStr);
  const nome = info ? info.persona.nome : `#${idStr}`;

  const msg = eraInDubbio
    ? `Sei sicuro di voler TOGLIERE "In dubbio" a ${nome}?`
    : `Sei sicuro di voler segnare ${nome} come IN DUBBIO?`;

  chiediConferma("Conferma dubbio", msg, () => {
    if (!eraInDubbio) {
      dubbiSalvati[idStr] = true;
      delete votiSalvati[idStr];
      delete ricontattareSalvati[idStr];
      dubbiRef.child(idStr).set(true);
      votiRef.child(idStr).set(null);
      ricontattareRef.child(idStr).set(null);
      aggiungiVoceStorico(idStr, "dubbio");
    } else {
      delete dubbiSalvati[idStr];
      dubbiRef.child(idStr).set(null);
      rimuoviVociPrecedentiPersona(idStr);
    }

    registraAggiornamento(!eraInDubbio ? `in dubbio: ${nome}` : `dubbio tolto: ${nome}`);
    pianificaAggiornamentoVista();
  });
}

function popolaFiltroVie() {
  if (filtroViePopolato || typeof ELETTORI_DATA === "undefined") return;
  ELETTORI_DATA.forEach((gruppo) => {
    const opt = document.createElement("option");
    opt.value = gruppo.via;
    opt.textContent = `${gruppo.via} (${gruppo.persone.length})`;
    viaFilter.appendChild(opt);
  });
  filtroViePopolato = true;
}

function aggiornaContatore() {
  const totaleVoti = Object.values(votiSalvati).filter(Boolean).length;
  const totaleRicontattare = Object.values(ricontattareSalvati).filter(Boolean).length;
  const totaleDubbi = Object.values(dubbiSalvati).filter(Boolean).length;
  validiCountEl.textContent = totaleVoti;
  if (ricontattareCountEl) ricontattareCountEl.textContent = totaleRicontattare;
  dubbiCountEl.textContent = totaleDubbi;
  const perc = ((totaleVoti / 1253) * 100).toFixed(1);
  percentualeVotiEl.textContent = `${perc}%`;
}

function renderElenco() {
  if (!auth.currentUser) {
    elencoContainer.innerHTML = "";
    return;
  }

  if (typeof ELETTORI_DATA === "undefined") {
    elencoContainer.innerHTML = "<p style='color:#f87171'>In attesa del file dati.js...</p>";
    return;
  }

  const terminiRicerca = normalizzaTesto(searchInput.value)
    .split(/\s+/)
    .filter(Boolean);
  const viaSelezionata = viaFilter.value;
  const soloSpuntati = onlyCheckedFilter.checked;
  const soloRicontattare = onlyCallbackFilter ? onlyCallbackFilter.checked : false;
  const soloInDubbio = onlyDoubtFilter.checked;

  elencoContainer.innerHTML = "";
  let risultatiTrovati = 0;

  ELETTORI_DATA.forEach((gruppo) => {
    if (viaSelezionata !== "TUTTE" && gruppo.via !== viaSelezionata) return;

    const personeFiltrate = gruppo.persone.filter((p) => {
      const idStr = String(p.prog);
      const isChecked = !!votiSalvati[idStr];
      const isCallback = !!ricontattareSalvati[idStr];
      const isDoubt = !!dubbiSalvati[idStr];

      if (soloSpuntati && !isChecked) return false;
      if (soloRicontattare && !isCallback) return false;
      if (soloInDubbio && !isDoubt) return false;

      if (terminiRicerca.length === 0) return true;
      const testoIndicizzato = normalizzaTesto(`${p.nome} ${p.indirizzo} ${gruppo.via} ${p.prog}`);
      return terminiRicerca.every((termine) => testoIndicizzato.includes(termine));
    });

    if (personeFiltrate.length === 0) return;
    risultatiTrovati += personeFiltrate.length;

    const votiNellaVia = gruppo.persone.filter((p) => votiSalvati[String(p.prog)]).length;

    const viaCard = document.createElement("div");
    viaCard.className = "via-group";

    const header = document.createElement("div");
    header.className = "via-header";
    header.innerHTML = `
      <span class="via-title">${gruppo.via}</span>
      <span class="via-badge">${votiNellaVia} / ${gruppo.persone.length} voti</span>
    `;

    const listDiv = document.createElement("div");
    listDiv.className = "via-list";

    header.addEventListener("click", () => listDiv.classList.toggle("collapsed"));

    personeFiltrate.forEach((persona) => {
      const idStr = String(persona.prog);
      const isChecked = !!votiSalvati[idStr];
      const isCallback = !!ricontattareSalvati[idStr];
      const isDoubt = !!dubbiSalvati[idStr];

      const row = document.createElement("div");
      row.className = `elettore-row ${isChecked ? "checked" : ""} ${isCallback ? "callback" : ""} ${isDoubt ? "doubt" : ""}`;

      row.innerHTML = `
        <div class="elettore-info">
          <span class="elettore-nome">${persona.nome}</span>
          <span class="elettore-dettagli">Nato il ${persona.nascita} • ${persona.indirizzo}</span>
        </div>
        <div class="elettore-actions">
          <button type="button" class="icon-action-btn callback-btn ${isCallback ? "active" : ""}" aria-pressed="${isCallback}" aria-label="${isCallback ? "Rimuovi da ricontattare" : "Segna come da ricontattare"}" title="Da ricontattare">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
            </svg>
          </button>
          <button type="button" class="icon-action-btn doubt-btn ${isDoubt ? "active" : ""}" aria-pressed="${isDoubt}" aria-label="${isDoubt ? "Rimuovi stato in dubbio" : "Segna come in dubbio"}" title="In dubbio">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9"></circle>
              <path d="M9.5 9a2.5 2.5 0 0 1 4.5 1.5c0 1.5-2 2-2 3.5"></path>
              <circle cx="12" cy="17" r="0.8" fill="currentColor"></circle>
            </svg>
          </button>
          <input type="checkbox" class="vote-checkbox" ${isChecked ? "checked" : ""} aria-label="Voto valido per ${persona.nome}" />
        </div>
      `;

      row.querySelector(".elettore-info").addEventListener("click", () => toggleVoto(idStr));
      row.querySelector(".callback-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        toggleRicontattare(idStr);
      });
      row.querySelector(".doubt-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        toggleDubbio(idStr);
      });
      const checkbox = row.querySelector("input[type='checkbox']");
      checkbox.addEventListener("click", (e) => {
        e.preventDefault();
        toggleVoto(idStr);
      });

      listDiv.appendChild(row);
    });

    viaCard.appendChild(header);
    viaCard.appendChild(listDiv);
    elencoContainer.appendChild(viaCard);
  });

  if (risultatiTrovati === 0) {
    elencoContainer.innerHTML = `<p style="text-align:center; color:#8f95b2; padding:30px;">Nessun nominativo trovato.</p>`;
  }
}

function aggiornaVistaDati() {
  aggiornaContatore();
  renderElenco();
  renderStorico();
}

function pianificaAggiornamentoVista() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(aggiornaVistaDati, 40);
}

function avviaAscoltoTempoReale() {
  if (listenerAttivi) return;
  listenerAttivi = true;
  votiRef.on(
    "value",
    (s) => { votiSalvati = s.val() || {}; pianificaAggiornamentoVista(); },
    (err) => console.error("Errore votiRef:", err)
  );
  ricontattareRef.on(
    "value",
    (s) => { ricontattareSalvati = s.val() || {}; pianificaAggiornamentoVista(); },
    (err) => console.error("Errore ricontattareRef:", err)
  );
  dubbiRef.on(
    "value",
    (s) => { dubbiSalvati = s.val() || {}; pianificaAggiornamentoVista(); },
    (err) => console.error("Errore dubbiRef:", err)
  );
  storicoRef.on(
    "value",
    (s) => { storicoSelezioni = s.val() || {}; renderStorico(); },
    (err) => console.error("Errore storicoRef:", err)
  );
  metaRef.on(
    "value",
    (s) => aggiornaEtichettaSync(s.val()),
    (err) => console.error("Errore metaRef:", err)
  );
}

function fermaAscoltoTempoReale() {
  if (!listenerAttivi) return;
  clearTimeout(renderTimer);
  votiRef.off("value");
  ricontattareRef.off("value");
  dubbiRef.off("value");
  storicoRef.off("value");
  metaRef.off("value");
  listenerAttivi = false;
  votiSalvati = {};
  ricontattareSalvati = {};
  dubbiSalvati = {};
  storicoSelezioni = {};
  aggiornaContatore();
  lastSyncLabel.classList.add("hidden");
  elencoContainer.innerHTML = "";
  historyListContainer.innerHTML = "";
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.classList.add("hidden");
  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = "Accesso in corso...";
  try {
    await auth.signInWithEmailAndPassword(normalizzaIdentificativo(loginUsername.value), loginPassword.value);
  } catch {
    loginError.textContent = "Nome utente o password non validi.";
    loginError.classList.remove("hidden");
  } finally {
    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = "Accedi";
  }
});

logoutBtn.addEventListener("click", async () => {
  fontSizePopover.classList.add("hidden");
  fontSizeBtn.classList.remove("active");
  apriVistaElenco();
  fermaAscoltoTempoReale();
  await auth.signOut();
});

auth.onAuthStateChanged((user) => {
  if (user) {
    loginScreen.classList.add("hidden");
    appMain.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    fontSizeBtn.classList.remove("hidden");
    historyNavBtn.classList.remove("hidden");
    brandStatic.classList.add("hidden");
    impostaMembroDispositivo(ottieniMembroDispositivo());
    activeUserLabel.textContent = `Utente: ${formattaNomeUtenteVisibile(user.email)} • Sincronizzazione live attiva`;
    popolaFiltroVie();
    avviaAscoltoTempoReale();
  } else {
    fermaAscoltoTempoReale();
    apriVistaElenco();
    appMain.classList.add("hidden");
    logoutBtn.classList.add("hidden");
    fontSizeBtn.classList.add("hidden");
    fontSizePopover.classList.add("hidden");
    historyNavBtn.classList.add("hidden");
    brandStatic.classList.remove("hidden");
    loginScreen.classList.remove("hidden");
  }
});

searchInput.addEventListener("input", renderElenco);
clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  renderElenco();
  searchInput.focus();
});
viaFilter.addEventListener("change", renderElenco);

onlyCheckedFilter.addEventListener("change", () => {
  if (onlyCheckedFilter.checked) {
    if (onlyCallbackFilter) onlyCallbackFilter.checked = false;
    onlyDoubtFilter.checked = false;
  }
  renderElenco();
});
if (onlyCallbackFilter) {
  onlyCallbackFilter.addEventListener("change", () => {
    if (onlyCallbackFilter.checked) {
      onlyCheckedFilter.checked = false;
      onlyDoubtFilter.checked = false;
    }
    renderElenco();
  });
}
onlyDoubtFilter.addEventListener("change", () => {
  if (onlyDoubtFilter.checked) {
    onlyCheckedFilter.checked = false;
    if (onlyCallbackFilter) onlyCallbackFilter.checked = false;
  }
  renderElenco();
});

document.getElementById("exportBtn").addEventListener("click", () => {
  if (!auth.currentUser) return;
  const payload = { voti: votiSalvati, ricontattare: ricontattareSalvati, dubbi: dubbiSalvati };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `voti_validi_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("importBtn").addEventListener("click", () => {
  if (!auth.currentUser) return;
  document.getElementById("importFile").click();
});

document.getElementById("importFile").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file || !auth.currentUser) return;
  const reader = new FileReader();
  reader.onload = (event) => {
    try {
      const parsed = JSON.parse(event.target.result);
      const importVoti = parsed && parsed.voti ? parsed.voti : parsed;
      const importRic = parsed && parsed.ricontattare ? parsed.ricontattare : {};
      const importDubbi = parsed && parsed.dubbi ? parsed.dubbi : {};
      votiRef.set({ ...votiSalvati, ...importVoti });
      ricontattareRef.set({ ...ricontattareSalvati, ...importRic });
      dubbiRef.set({ ...dubbiSalvati, ...importDubbi });
      registraAggiornamento("importazione JSON");
      alert("Voti importati e sincronizzati con successo!");
    } catch {
      alert("File non valido.");
    } finally {
      e.target.value = "";
    }
  };
  reader.readAsText(file);
});

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  aggiornaStatoBannerInstallazione();
});

window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  if (installBanner) {
    installBanner.classList.add("hidden");
    installBanner.style.display = "none";
  }
});

installBtn.addEventListener("click", async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted" && installBanner) {
      installBanner.classList.add("hidden");
      installBanner.style.display = "none";
    }
    deferredPrompt = null;
  } else {
    iosModal.classList.remove("hidden");
  }
});

closeIosModal.addEventListener("click", () => iosModal.classList.add("hidden"));

reloadUpdateBtn.addEventListener("click", () => {
  if (waitingWorker) waitingWorker.postMessage({ type: "SKIP_WAITING" });
  else window.location.reload();
});

impostaMembroDispositivo(ottieniMembroDispositivo());
inizializzaScalaTesto();
aggiornaStatoBannerInstallazione();

function applicaAggiornamentoAutomaticoSeSicuro(worker) {
  waitingWorker = worker;
  updateBannerText.textContent = "Aggiornamento in corso...";
  updateBanner.classList.remove("hidden");
  if (Date.now() - ultimaInterazioneUtente > 3000) {
    worker.postMessage({ type: "SKIP_WAITING" });
  } else {
    updateBannerText.textContent = "Nuova versione pronta";
  }
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((reg) => {
    swRegistration = reg;
    setInterval(() => reg.update().catch(() => {}), 5 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });

    if (reg.waiting) applicaAggiornamentoAutomaticoSeSicuro(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const nuovoWorker = reg.installing;
      if (!nuovoWorker) return;
      nuovoWorker.addEventListener("statechange", () => {
        if (nuovoWorker.state === "installed" && navigator.serviceWorker.controller) {
          applicaAggiornamentoAutomaticoSeSicuro(nuovoWorker);
        }
      });
    });
  }).catch(() => {});

  let ricaricato = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (ricaricato) return;
    ricaricato = true;
    window.location.reload();
  });
}
