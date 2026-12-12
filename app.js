const firebaseConfig = {
  apiKey: "AIzaSyBKXsh5sR-rQygU1DL1uVhNOkffTGM_TpM",
  authDomain: "i-miei-voti.firebaseapp.com",
  databaseURL: "https://i-miei-voti-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "i-miei-voti",
  storageBucket: "i-miei-voti.firebasestorage.app",
  messagingSenderId: "998747726033",
  appId: "1:998747726033:web:badbfa41c141c85d7f65f0"
};

// Suffisso fisso aggiunto automaticamente a qualsiasi nome utente inserito senza "@"
const SUFFISSO_UTENTE = "@voti.local";

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.database();
const votiRef = db.ref("voti");

let votiSalvati = {};
let filtroViePopolato = false;
let listenerAttivo = false;
let deferredPrompt = null;

const loginScreen = document.getElementById("loginScreen");
const loginForm = document.getElementById("loginForm");
const loginUsername = document.getElementById("loginUsername");
const loginPassword = document.getElementById("loginPassword");
const loginSubmitBtn = document.getElementById("loginSubmitBtn");
const loginError = document.getElementById("loginError");

const appMain = document.getElementById("appMain");
const activeUserLabel = document.getElementById("activeUserLabel");
const logoutBtn = document.getElementById("logoutBtn");
const topSearchBtn = document.getElementById("topSearchBtn");
const controlsCard = document.getElementById("controlsCard");

const validiCountEl = document.getElementById("validiCount");
const percentualeVotiEl = document.getElementById("percentualeVoti");
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearch");
const viaFilter = document.getElementById("viaFilter");
const onlyCheckedFilter = document.getElementById("onlyCheckedFilter");
const elencoContainer = document.getElementById("elencoContainer");
const installBtn = document.getElementById("installBtn");
const iosModal = document.getElementById("iosModal");
const closeIosModal = document.getElementById("closeIosModal");

function normalizzaIdentificativo(valore) {
  const pulito = valore
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!pulito) return "";
  return pulito.includes("@") ? pulito : `${pulito}${SUFFISSO_UTENTE}`;
}

function formattaNomeUtenteVisibile(emailUtente) {
  if (!emailUtente) return "";
  return emailUtente.endsWith(SUFFISSO_UTENTE)
    ? emailUtente.slice(0, -SUFFISSO_UTENTE.length)
    : emailUtente;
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
  validiCountEl.textContent = totaleVoti;
  const perc = ((totaleVoti / 1253) * 100).toFixed(1);
  percentualeVotiEl.textContent = `${perc}%`;
}

function toggleVoto(progId) {
  if (!auth.currentUser) return;
  const nuovoStato = !votiSalvati[progId] ? true : null;
  votiRef.child(String(progId)).set(nuovoStato);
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

  const query = searchInput.value.trim().toLowerCase();
  const viaSelezionata = viaFilter.value;
  const soloSpuntati = onlyCheckedFilter.checked;

  elencoContainer.innerHTML = "";
  let risultatiTrovati = 0;

  ELETTORI_DATA.forEach((gruppo) => {
    if (viaSelezionata !== "TUTTE" && gruppo.via !== viaSelezionata) return;

    const personeFiltrate = gruppo.persone.filter((p) => {
      const isChecked = !!votiSalvati[p.prog];
      if (soloSpuntati && !isChecked) return false;
      if (!query) return true;
      return (
        p.nome.toLowerCase().includes(query) ||
        p.indirizzo.toLowerCase().includes(query) ||
        String(p.prog).includes(query)
      );
    });

    if (personeFiltrate.length === 0) return;
    risultatiTrovati += personeFiltrate.length;

    const votiNellaVia = gruppo.persone.filter((p) => votiSalvati[p.prog]).length;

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

    header.addEventListener("click", () => {
      listDiv.classList.toggle("collapsed");
    });

    personeFiltrate.forEach((persona) => {
      const isChecked = !!votiSalvati[persona.prog];
      const row = document.createElement("div");
      row.className = `elettore-row ${isChecked ? "checked" : ""}`;

      row.innerHTML = `
        <div class="elettore-info">
          <span class="elettore-nome">${persona.nome}</span>
          <span class="elettore-dettagli">Nato il ${persona.nascita} • ${persona.indirizzo}</span>
        </div>
        <input type="checkbox" class="vote-checkbox" ${isChecked ? "checked" : ""} />
      `;

      row.addEventListener("click", (e) => {
        if (e.target.tagName !== "INPUT") {
          toggleVoto(persona.prog);
        }
      });

      const checkbox = row.querySelector("input");
      checkbox.addEventListener("change", () => toggleVoto(persona.prog));

      listDiv.appendChild(row);
    });

    viaCard.appendChild(header);
    viaCard.appendChild(listDiv);
    elencoContainer.appendChild(viaCard);
  });

  if (risultatiTrovati === 0) {
    elencoContainer.innerHTML = `<p style="text-align:center; color:#8f95b2; padding:30px;">Nessun nominativo trovato.</p>`;
  }

  if (query.length >= 2) {
    const firstMatch = elencoContainer.querySelector(".elettore-row");
    if (firstMatch) {
      firstMatch.classList.add("highlight-match");
      firstMatch.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
}

function avviaAscoltoTempoReale() {
  if (listenerAttivo) return;
  listenerAttivo = true;

  votiRef.on("value", (snapshot) => {
    votiSalvati = snapshot.val() || {};
    aggiornaContatore();
    renderElenco();
  });
}

function fermaAscoltoTempoReale() {
  if (!listenerAttivo) return;
  votiRef.off("value");
  listenerAttivo = false;
  votiSalvati = {};
  aggiornaContatore();
  elencoContainer.innerHTML = "";
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.classList.add("hidden");
  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = "Accesso in corso...";

  const identificativo = normalizzaIdentificativo(loginUsername.value);

  try {
    await auth.signInWithEmailAndPassword(identificativo, loginPassword.value);
  } catch (err) {
    loginError.textContent = "Nome utente o password non validi.";
    loginError.classList.remove("hidden");
  } finally {
    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = "Accedi";
  }
});

logoutBtn.addEventListener("click", async () => {
  fermaAscoltoTempoReale();
  await auth.signOut();
});

auth.onAuthStateChanged((user) => {
  if (user) {
    loginScreen.classList.add("hidden");
    appMain.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    topSearchBtn.classList.remove("hidden");
    const nomeUtente = formattaNomeUtenteVisibile(user.email);
    activeUserLabel.textContent = `Utente: ${nomeUtente} • Sincronizzazione live attiva`;
    popolaFiltroVie();
    avviaAscoltoTempoReale();
  } else {
    fermaAscoltoTempoReale();
    appMain.classList.add("hidden");
    logoutBtn.classList.add("hidden");
    topSearchBtn.classList.add("hidden");
    loginScreen.classList.remove("hidden");
  }
});

topSearchBtn.addEventListener("click", () => {
  controlsCard.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => searchInput.focus(), 250);
});

searchInput.addEventListener("input", renderElenco);
clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  renderElenco();
});
viaFilter.addEventListener("change", renderElenco);
onlyCheckedFilter.addEventListener("change", renderElenco);

document.getElementById("exportBtn").addEventListener("click", () => {
  if (!auth.currentUser) return;
  const blob = new Blob([JSON.stringify(votiSalvati, null, 2)], { type: "application/json" });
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
      const imported = JSON.parse(event.target.result);
      const uniti = { ...votiSalvati, ...imported };
      votiRef.set(uniti);
      alert("Voti importati e sincronizzati con successo!");
    } catch {
      alert("File non valido.");
    }
  };
  reader.readAsText(file);
});

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

installBtn.addEventListener("click", async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      document.getElementById("installBanner").style.display = "none";
    }
    deferredPrompt = null;
  } else {
    iosModal.classList.remove("hidden");
  }
});

closeIosModal.addEventListener("click", () => {
  iosModal.classList.add("hidden");
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
