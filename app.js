const STATI_LAVORO = {
  "da-analizzare": { label: "Da analizzare", action: "Analizzare il dispositivo", rank: 0 },
  "preventivo-da-fare": { label: "Preventivo da fare", action: "Fare il preventivo", rank: 1 },
  "in-attesa-cliente": { label: "In attesa cliente", action: "Aspettare risposta del cliente", rank: 2 },
  "ricambi-da-ordinare": { label: "Ricambi da ordinare", action: "Ordinare i ricambi", rank: 3 },
  "in-attesa-ricambi": { label: "In attesa ricambi", action: "Aspettare i ricambi", rank: 4 },
  "ricambi-arrivati": { label: "Ricambi arrivati", action: "Iniziare la riparazione", rank: 5 },
  "in-lavorazione": { label: "In lavorazione", action: "Completare la riparazione", rank: 6 },
  "pronto-da-consegnare": { label: "Pronto da consegnare", action: "Consegnare al cliente", rank: 7 },
  consegnato: { label: "Consegnato", action: "Lavoro chiuso", rank: 8 },
};

const ORDINE_STATI = Object.keys(STATI_LAVORO);
const STATI_DA_FARE = new Set([
  "da-analizzare",
  "preventivo-da-fare",
  "ricambi-da-ordinare",
  "ricambi-arrivati",
  "in-lavorazione",
  "pronto-da-consegnare",
]);

const COLORI_STATO = {
  "da-analizzare": "rosso",
  "preventivo-da-fare": "rosso",
  "in-attesa-cliente": "arancione",
  "ricambi-da-ordinare": "rosso",
  "in-attesa-ricambi": "arancione",
  "ricambi-arrivati": "rosso",
  "in-lavorazione": "arancione",
  "pronto-da-consegnare": "verde",
  consegnato: "verde",
};

const state = {
  investimenti: [],
  trades: [],
  promemoria: [],
  valoriMensili: [],
};

const deletedState = {
  investimenti: [],
  trades: [],
  promemoria: [],
  valoriMensili: [],
};

let lastCloudUpdatedAt = 0;

const elementi = {
  tabs: document.querySelectorAll(".tab"),
  panels: document.querySelectorAll(".panel"),
  formPromemoria: document.getElementById("form-promemoria"),
  formTitle: document.getElementById("form-title"),
  listaPromemoria: document.getElementById("lista-promemoria"),
  listaDaFare: document.getElementById("lista-da-fare"),
  totaleDaSeguire: document.getElementById("totale-da-seguire"),
  totalePreventivi: document.getElementById("totale-preventivi"),
  totaleAttesaRicambi: document.getElementById("totale-attesa-ricambi"),
  totalePronti: document.getElementById("totale-pronti"),
  totaleCostiPezzi: document.getElementById("totale-costi-pezzi"),
  totaleRicaviCliente: document.getElementById("totale-ricavi-cliente"),
  totaleDaIncassare: document.getElementById("totale-da-incassare"),
  totaleMargine: document.getElementById("totale-margine"),
  utileMeseCorrente: document.getElementById("utile-mese-corrente"),
  utileTotale: document.getElementById("utile-totale"),
  listaGuadagni: document.getElementById("lista-guadagni"),
  listaLavoriFatti: document.getElementById("lista-lavori-fatti"),
  filterNonPagati: document.getElementById("filter-non-pagati"),
  filterStato: document.getElementById("filter-stato"),
  filterRicerca: document.getElementById("filter-ricerca"),
  syncStatus: document.getElementById("sync-status"),
  promemoriaSubmit: document.getElementById("promemoria-submit"),
  promemoriaCancel: document.getElementById("promemoria-cancel"),
  formBuySell: document.getElementById("form-buy-sell"),
  buySellFormTitle: document.getElementById("buy-sell-form-title"),
  buySellSubmit: document.getElementById("buy-sell-submit"),
  buySellCancel: document.getElementById("buy-sell-cancel"),
  aggiungiRicambio: document.getElementById("aggiungi-ricambio"),
  listaRicambiForm: document.getElementById("lista-ricambi-form"),
  buySellRiepilogo: document.getElementById("buy-sell-riepilogo"),
  listaBuySell: document.getElementById("lista-buy-sell"),
  buySellDaVendere: document.getElementById("buy-sell-da-vendere"),
  buySellImpegnati: document.getElementById("buy-sell-impegnati"),
  buySellUtilePrevisto: document.getElementById("buy-sell-utile-previsto"),
  buySellUtileRealizzato: document.getElementById("buy-sell-utile-realizzato"),
};

let autenticato = false;

const mostraApp = () => {
  document.getElementById("login-screen").hidden = true;
  document.getElementById("app").hidden = false;
};

const mostraLogin = () => {
  autenticato = false;
  document.getElementById("app").hidden = true;
  document.getElementById("login-screen").hidden = false;
};

const formatCurrency = (value) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
  }).format(value || 0);

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const getSyncKey = () => "principale";

const setSyncStatus = (message) => {
  elementi.syncStatus.textContent = message;
  elementi.syncStatus.classList.toggle(
    "is-error",
    message.toLowerCase().includes("errore")
  );
};

const statoDaVecchiCampi = (p) => {
  if (p.completato) return "pronto-da-consegnare";
  if (p.prodottiArrivati) return "ricambi-arrivati";
  if (p.prodottiOrdinati) return "in-attesa-ricambi";
  if (p.statoCliente === "attesa-cliente") return "in-attesa-cliente";
  if (p.analisiFatta) return "preventivo-da-fare";
  return "in-attesa-ricambi";
};

const sincronizzaCampiLegacy = (p) => {
  const rank = STATI_LAVORO[p.statoLavoro]?.rank ?? 6;
  p.analisiFatta = rank >= STATI_LAVORO["preventivo-da-fare"].rank;
  p.prodottiOrdinati = rank >= STATI_LAVORO["in-attesa-ricambi"].rank;
  p.prodottiArrivati = rank >= STATI_LAVORO["ricambi-arrivati"].rank;
  p.completato = rank >= STATI_LAVORO["pronto-da-consegnare"].rank;
  p.statoCliente =
    p.statoLavoro === "in-attesa-cliente" ? "attesa-cliente" : "in-lavorazione";
  return p;
};

const normalizzaPromemoria = (p) => {
  const mancavaStato = !STATI_LAVORO[p.statoLavoro];
  if (mancavaStato) {
    p.statoLavoro = statoDaVecchiCampi(p);
    p.statoVerificato = true;
    p.updatedAt = Date.now();
  } else if (
    !p.statoVerificato &&
    p.statoLavoro === "in-lavorazione" &&
    String(p.data || "") <= "2026-12-10"
  ) {
    // I vecchi lavori aperti non avevano il dettaglio ricambi: Rosario ha
    // chiarito che molti erano in attesa ricambi, non da fare subito.
    p.statoLavoro = "in-attesa-ricambi";
    p.statoVerificato = true;
    p.updatedAt = Date.now();
  }
  p.scadenza = p.scadenza || "";
  p.prossimaAzione = p.prossimaAzione || "";
  return sincronizzaCampiLegacy(p);
};

const normalizzaTrade = (t) => {
  t.tipo = "buy-sell";
  t.oggetto = t.oggetto || t.nome || t.descrizione || t.prodotto || "";
  t.prezzoAcquisto = Number(t.prezzoAcquisto ?? t.acquisto ?? t.costo ?? 0) || 0;
  t.prezzoRivendita =
    Number(t.prezzoRivendita ?? t.rivendita ?? t.prezzoVendita ?? t.vendita ?? 0) || 0;
  if (!Array.isArray(t.ricambi)) {
    t.ricambi =
      Number(t.costoRicambi) > 0
        ? [{ id: crypto.randomUUID(), nome: "Ricambi", costo: Number(t.costoRicambi) }]
        : [];
  }
  t.ricambi = t.ricambi.map((r) => ({
    id: r.id || crypto.randomUUID(),
    nome: r.nome || "",
    costo: Number(r.costo) || 0,
  }));
  t.stato = t.stato === "venduto" ? "venduto" : "da-vendere";
  return t;
};

const normalizzaTutti = () => {
  state.promemoria = state.promemoria.map(normalizzaPromemoria);
  state.trades = state.trades.map(normalizzaTrade);
};

const costoRicambiTrade = (t) =>
  (t.ricambi || []).reduce((acc, r) => acc + (Number(r.costo) || 0), 0);
const totaleCostiTrade = (t) => (Number(t.prezzoAcquisto) || 0) + costoRicambiTrade(t);
const utileTrade = (t) => (Number(t.prezzoRivendita) || 0) - totaleCostiTrade(t);

const prossimaAzione = (p) =>
  p.prossimaAzione?.trim() || STATI_LAVORO[p.statoLavoro]?.action || "Controllare il lavoro";

const dataValida = (value) => {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const scadenzaInfo = (p) => {
  if (!p.scadenza || p.statoLavoro === "consegnato") return null;
  const scadenza = dataValida(p.scadenza);
  if (!scadenza) return null;
  const oggi = new Date();
  oggi.setHours(0, 0, 0, 0);
  const giorni = Math.round((scadenza - oggi) / 86400000);
  if (giorni < 0) return { label: `Scaduto da ${Math.abs(giorni)} giorni`, classe: "danger", giorni };
  if (giorni === 0) return { label: "Scade oggi", classe: "warning", giorni };
  if (giorni === 1) return { label: "Scade domani", classe: "warning", giorni };
  return { label: `Scadenza ${p.scadenza}`, classe: "", giorni };
};

const ordinaLavori = (a, b) => {
  const scadenzaA = scadenzaInfo(a)?.giorni ?? 9999;
  const scadenzaB = scadenzaInfo(b)?.giorni ?? 9999;
  if (scadenzaA !== scadenzaB) return scadenzaA - scadenzaB;
  const rankA = STATI_LAVORO[a.statoLavoro]?.rank ?? 99;
  const rankB = STATI_LAVORO[b.statoLavoro]?.rank ?? 99;
  if (rankA !== rankB) return rankA - rankB;
  return String(a.data || "").localeCompare(String(b.data || ""));
};

const calcolaTotali = () => {
  normalizzaTutti();
  const daSeguire = state.promemoria.filter((p) => p.statoLavoro !== "consegnato");
  elementi.totaleDaSeguire.textContent = daSeguire.length;
  elementi.totalePreventivi.textContent = state.promemoria.filter(
    (p) => p.statoLavoro === "preventivo-da-fare"
  ).length;
  elementi.totaleAttesaRicambi.textContent = state.promemoria.filter(
    (p) => p.statoLavoro === "in-attesa-ricambi"
  ).length;
  elementi.totalePronti.textContent = state.promemoria.filter(
    (p) => p.statoLavoro === "pronto-da-consegnare"
  ).length;
  elementi.totaleCostiPezzi.textContent = formatCurrency(
    state.promemoria.reduce((acc, p) => acc + (p.costoPezzi || 0), 0)
  );
  elementi.totaleRicaviCliente.textContent = formatCurrency(
    state.promemoria.reduce((acc, p) => acc + (p.prezzoCliente || 0), 0)
  );
  elementi.totaleDaIncassare.textContent = formatCurrency(
    state.promemoria
      .filter((p) => !p.pagato)
      .reduce((acc, p) => acc + (p.prezzoCliente || 0), 0)
  );
  elementi.totaleMargine.textContent = formatCurrency(
    state.promemoria.reduce(
      (acc, p) => acc + (p.prezzoCliente || 0) - (p.costoPezzi || 0),
      0
    )
  );
};

const notaDaFare = (p) => Boolean(String(p.note || "").trim()) && !p.notaFatta;

const bloccaChiusuraPerNota = (p, nuovoStato) => {
  if (nuovoStato !== "consegnato") return false;
  const blocchi = [];
  if (notaDaFare(p)) blocchi.push(`fai la nota: ${p.note}`);
  if (!p.pagato) blocchi.push("segna il lavoro come pagato");
  if (blocchi.length === 0) return false;
  window.alert(`Prima ${blocchi.join(" e ")}`);
  return true;
};

const creaSchedaLavoro = (p, compatta = false) => {
  const item = document.createElement("div");
  const scadenza = scadenzaInfo(p);
  const stato = STATI_LAVORO[p.statoLavoro];
  const indiceStato = ORDINE_STATI.indexOf(p.statoLavoro);
  const prossimoStato = ORDINE_STATI[indiceStato + 1];
  const coloreStato = COLORI_STATO[p.statoLavoro] || "arancione";
  item.className = `item is-state-${coloreStato}`;

  item.innerHTML = `
    <div class="item-header">
      <div>
        <div class="item-title">${escapeHtml(p.dispositivo)}</div>
        <div class="item-meta">${escapeHtml(p.intervento)} · ${escapeHtml(p.data)}</div>
        <div class="item-meta">${escapeHtml(p.nome)} ${escapeHtml(p.cognome)}</div>
      </div>
      <div class="badge-group">
        <div class="badge state-badge is-${coloreStato}">${escapeHtml(stato.label)}</div>
        ${scadenza ? `<div class="badge ${scadenza.classe}">${escapeHtml(scadenza.label)}</div>` : ""}
      </div>
    </div>
    <div class="next-action"><strong>Prossima azione:</strong> ${escapeHtml(prossimaAzione(p))}</div>
    <div class="item-header">
        <div class="item-meta">Costo ricambi</div>
        <strong>${formatCurrency(p.costoPezzi || 0)}</strong>
      </div>
      <div class="item-header">
        <div class="item-meta">Prezzo cliente</div>
        <strong>${formatCurrency(p.prezzoCliente || 0)}</strong>
      </div>
      <div class="item-header">
        <div class="item-meta">Pagamento</div>
        <div class="badge ${p.pagato ? "success" : "warning"}">${p.pagato ? "pagato" : "da pagare"}</div>
      </div>
      ${String(p.note || "").trim() ? `
      <div class="note-flag ${p.notaFatta ? "is-done" : ""}">
        <div>
          <span class="note-flag-label">${p.notaFatta ? "Nota fatta" : "Nota da fare"}</span>
          <div class="note-flag-text">${escapeHtml(p.note)}</div>
        </div>
        <button class="ghost" type="button" data-note-done="${escapeHtml(p.id)}">${p.notaFatta ? "Riapri nota" : "Nota fatta"}</button>
      </div>` : '<div class="item-meta">Nessuna nota</div>'}
    <label class="state-select">
      Stato
      <select data-state="${escapeHtml(p.id)}">
        ${ORDINE_STATI.map((stato) => `<option value="${stato}"${stato === p.statoLavoro ? " selected" : ""}>${escapeHtml(STATI_LAVORO[stato].label)}</option>`).join("")}
      </select>
    </label>
    <div class="item-actions">
      ${prossimoStato ? `<button class="primary" data-next="${escapeHtml(p.id)}">Avanti: ${escapeHtml(STATI_LAVORO[prossimoStato].label)}</button>` : ""}
      <button class="ghost" data-pay="${escapeHtml(p.id)}">${p.pagato ? "Segna non pagato" : "Segna pagato"}</button>
      <button class="ghost" data-edit="${escapeHtml(p.id)}">Modifica</button>
      <button class="ghost" data-remove="${escapeHtml(p.id)}">Rimuovi</button>
    </div>
  `;

  item.querySelector("[data-note-done]")?.addEventListener("click", () => {
    p.notaFatta = !p.notaFatta;
    p.updatedAt = Date.now();
    aggiornaUI(true);
    scheduleUpload();
  });

  item.querySelector("[data-state]").addEventListener("change", (event) => {
    if (bloccaChiusuraPerNota(p, event.target.value)) {
      event.target.value = p.statoLavoro;
      event.target.blur();
      return;
    }
    p.statoLavoro = event.target.value;
    if (p.statoLavoro === "consegnato" && !p.dataConsegna) {
      p.dataConsegna = new Date().toISOString().slice(0, 10);
    }
    p.statoVerificato = true;
    p.prossimaAzione = "";
    sincronizzaCampiLegacy(p);
    p.updatedAt = Date.now();
    aggiornaUI();
    scheduleUpload();
  });

  item.querySelector("[data-next]")?.addEventListener("click", () => {
    if (bloccaChiusuraPerNota(p, prossimoStato)) return;
    p.statoLavoro = prossimoStato;
    if (p.statoLavoro === "consegnato" && !p.dataConsegna) {
      p.dataConsegna = new Date().toISOString().slice(0, 10);
    }
    p.statoVerificato = true;
    p.prossimaAzione = "";
    sincronizzaCampiLegacy(p);
    p.updatedAt = Date.now();
    aggiornaUI();
    scheduleUpload();
  });

  item.querySelector("[data-pay]").addEventListener("click", () => {
    p.pagato = !p.pagato;
    p.dataPagamento = p.pagato ? new Date().toISOString().slice(0, 10) : "";
    p.updatedAt = Date.now();
    aggiornaUI(true);
    scheduleUpload();
  });

  item.querySelector("[data-edit]").addEventListener("click", () => {
    setPromemoriaEditMode(p);
    cambiaTab("nuovo-lavoro");
  });

  item.querySelector("[data-remove]").addEventListener("click", () => {
    if (!window.confirm("Rimuovere questo lavoro?")) return;
    state.promemoria = state.promemoria.filter((x) => x.id !== p.id);
    deletedState.promemoria.push({ id: p.id, deletedAt: Date.now() });
    aggiornaUI();
    scheduleUpload();
  });

  return item;
};

const renderDaFare = () => {
  elementi.listaDaFare.innerHTML = "";
  const lavori = state.promemoria
    .filter((p) => {
      if (["consegnato", "in-attesa-ricambi", "in-attesa-cliente"].includes(p.statoLavoro)) return false;
      const scadenza = scadenzaInfo(p);
      return STATI_DA_FARE.has(p.statoLavoro) || (scadenza && scadenza.giorni <= 1);
    })
    .slice()
    .sort(ordinaLavori);

  if (lavori.length === 0) {
    elementi.listaDaFare.innerHTML = '<p class="item-meta">Nessuna azione urgente. Controlla gli stati in attesa più sotto.</p>';
    return;
  }
  lavori.forEach((p) => elementi.listaDaFare.appendChild(creaSchedaLavoro(p, true)));
};

let renderInAttesa = false;
const staInteragendo = () => {
  const el = document.activeElement;
  return Boolean(
    el &&
      el.id !== "filter-ricerca" &&
      ["SELECT", "INPUT", "TEXTAREA"].includes(el.tagName)
  );
};

document.addEventListener("focusout", () => {
  setTimeout(() => {
    if (renderInAttesa && !staInteragendo()) {
      renderInAttesa = false;
      aggiornaUI();
    }
  }, 350);
});

const renderPromemoria = (forza = false) => {
  if (!forza && staInteragendo()) {
    renderInAttesa = true;
    return;
  }
  elementi.listaPromemoria.innerHTML = "";
  const statoFiltro = elementi.filterStato?.value || "";
  const soloNonPagati = elementi.filterNonPagati?.checked;
  const ricerca = (elementi.filterRicerca?.value || "").trim().toLowerCase();
  const lavori = state.promemoria
    .filter((p) => p.statoLavoro !== "consegnato")
    .filter((p) => !ricerca || [p.nome, p.cognome, p.dispositivo, p.intervento, p.note]
      .join(" ").toLowerCase().includes(ricerca))
    .filter((p) => !statoFiltro || p.statoLavoro === statoFiltro)
    .filter((p) => !soloNonPagati || !p.pagato)
    .slice()
    .sort(ordinaLavori);

  if (lavori.length === 0) {
    elementi.listaPromemoria.innerHTML = '<p class="item-meta">Nessun lavoro con questi filtri.</p>';
    return;
  }

  ORDINE_STATI.forEach((stato) => {
    const gruppo = lavori.filter((p) => p.statoLavoro === stato);
    if (gruppo.length === 0) return;
    const titolo = document.createElement("h4");
    titolo.className = "group-title";
    titolo.textContent = `${STATI_LAVORO[stato].label} (${gruppo.length})`;
    elementi.listaPromemoria.appendChild(titolo);
    gruppo.forEach((p) => elementi.listaPromemoria.appendChild(creaSchedaLavoro(p)));
  });
};


const creaSchedaBuySell = (t) => {
  const item = document.createElement("div");
  const venduto = t.stato === "venduto";
  const utile = utileTrade(t);
  item.className = `item is-state-${venduto ? "verde" : "arancione"}`;
  item.innerHTML = `
    <div class="item-header">
      <div>
        <div class="item-title">${escapeHtml(t.oggetto)}</div>
        <div class="item-meta">${venduto ? "Venduto" : "Da vendere"}</div>
      </div>
      <div class="badge ${venduto ? "success" : "warning"}">${venduto ? "Venduto" : "Da vendere"}</div>
    </div>
    <div class="item-header"><div class="item-meta">Acquisto</div><strong>${formatCurrency(t.prezzoAcquisto)}</strong></div>
    ${(t.ricambi || []).map((r) => `<div class="item-header"><div class="item-meta">Ricambio: ${escapeHtml(r.nome || "Senza nome")}</div><strong>${formatCurrency(r.costo)}</strong></div>`).join("")}
    <div class="item-header"><div class="item-meta">Totale costi</div><strong>${formatCurrency(totaleCostiTrade(t))}</strong></div>
    <div class="item-header"><div class="item-meta">Rivendita</div><strong>${formatCurrency(t.prezzoRivendita)}</strong></div>
    <div class="item-header">
      <div class="item-meta">${venduto ? "Utile realizzato" : "Utile previsto"}</div>
      <strong class="${utile < 0 ? "profit-negative" : "profit-positive"}">${formatCurrency(utile)}</strong>
    </div>
    <div class="item-actions">
      <button class="primary" type="button" data-buy-sell-toggle="${escapeHtml(t.id)}">${venduto ? "Segna da vendere" : "Segna venduto"}</button>
      <button class="ghost" type="button" data-buy-sell-edit="${escapeHtml(t.id)}">Modifica</button>
      <button class="ghost" type="button" data-buy-sell-remove="${escapeHtml(t.id)}">Rimuovi</button>
    </div>
  `;
  item.querySelector("[data-buy-sell-toggle]").addEventListener("click", () => {
    t.stato = venduto ? "da-vendere" : "venduto";
    t.dataVendita = venduto ? "" : new Date().toISOString().slice(0, 10);
    t.updatedAt = Date.now();
    aggiornaUI(true);
    scheduleUpload();
  });
  item.querySelector("[data-buy-sell-edit]").addEventListener("click", () => {
    setBuySellEditMode(t);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  item.querySelector("[data-buy-sell-remove]").addEventListener("click", () => {
    if (!window.confirm("Rimuovere questo oggetto?")) return;
    state.trades = state.trades.filter((x) => x.id !== t.id);
    deletedState.trades.push({ id: t.id, deletedAt: Date.now() });
    aggiornaUI(true);
    scheduleUpload();
  });
  return item;
};

const renderBuySell = () => {
  if (!elementi.listaBuySell) return;
  const daVendere = state.trades.filter((t) => t.stato !== "venduto");
  const venduti = state.trades.filter((t) => t.stato === "venduto");
  elementi.buySellDaVendere.textContent = daVendere.length;
  elementi.buySellImpegnati.textContent = formatCurrency(
    daVendere.reduce((acc, t) => acc + totaleCostiTrade(t), 0)
  );
  elementi.buySellUtilePrevisto.textContent = formatCurrency(
    daVendere.reduce((acc, t) => acc + utileTrade(t), 0)
  );
  elementi.buySellUtileRealizzato.textContent = formatCurrency(
    venduti.reduce((acc, t) => acc + utileTrade(t), 0)
  );
  elementi.listaBuySell.innerHTML = "";
  if (state.trades.length === 0) {
    elementi.listaBuySell.innerHTML =
      '<p class="item-meta">Nessun oggetto ancora. Aggiungi il primo acquisto qui sopra.</p>';
    return;
  }
  [...daVendere, ...venduti].forEach((t) =>
    elementi.listaBuySell.appendChild(creaSchedaBuySell(t))
  );
};

const leggiRicambiForm = () =>
  Array.from(elementi.listaRicambiForm.querySelectorAll(".ricambio-row")).map((row) => ({
    id: row.dataset.id || crypto.randomUUID(),
    nome: row.querySelector("[name=ricambioNome]").value.trim(),
    costo: Number(row.querySelector("[name=ricambioCosto]").value) || 0,
  }));

const aggiornaRiepilogoBuySell = () => {
  if (!elementi.formBuySell) return;
  const acquisto = Number(elementi.formBuySell.prezzoAcquisto.value) || 0;
  const rivendita = Number(elementi.formBuySell.prezzoRivendita.value) || 0;
  const ricambi = leggiRicambiForm().reduce((acc, r) => acc + r.costo, 0);
  const totale = acquisto + ricambi;
  const utile = rivendita - totale;
  elementi.buySellRiepilogo.innerHTML = `
    <div class="item-header"><span>Totale ricambi</span><strong>${formatCurrency(ricambi)}</strong></div>
    <div class="item-header"><span>Totale costi</span><strong>${formatCurrency(totale)}</strong></div>
    <div class="item-header"><span>Utile previsto</span><strong class="${utile < 0 ? "profit-negative" : "profit-positive"}">${formatCurrency(utile)}</strong></div>`;
};

const aggiungiRigaRicambio = (ricambio = {}) => {
  const row = document.createElement("div");
  row.className = "ricambio-row";
  row.dataset.id = ricambio.id || crypto.randomUUID();
  row.innerHTML = `
    <label>
      Nome ricambio
      <input type="text" name="ricambioNome" placeholder="Esempio: display" value="${escapeHtml(ricambio.nome || "")}" />
    </label>
    <label>
      Costo (€)
      <input type="number" name="ricambioCosto" step="0.01" min="0" value="${ricambio.costo ?? ""}" />
    </label>
    <button class="ghost" type="button" data-remove-ricambio>Rimuovi</button>`;
  row.querySelector("[data-remove-ricambio]").addEventListener("click", () => {
    row.remove();
    aggiornaRiepilogoBuySell();
  });
  elementi.listaRicambiForm.appendChild(row);
  aggiornaRiepilogoBuySell();
  return row;
};

const setBuySellEditMode = (item) => {
  if (!elementi.formBuySell) return;
  elementi.listaRicambiForm.innerHTML = "";
  if (item) {
    elementi.formBuySell.dataset.editId = item.id;
    elementi.formBuySell.oggetto.value = item.oggetto || "";
    elementi.formBuySell.prezzoAcquisto.value = item.prezzoAcquisto ?? 0;
    elementi.formBuySell.prezzoRivendita.value = item.prezzoRivendita ?? 0;
    elementi.formBuySell.stato.value = item.stato || "da-vendere";
    (item.ricambi || []).forEach((r) => aggiungiRigaRicambio(r));
    elementi.buySellFormTitle.textContent = "Modifica oggetto";
    elementi.buySellSubmit.textContent = "Salva modifiche";
    elementi.buySellCancel.style.display = "inline-flex";
  } else {
    delete elementi.formBuySell.dataset.editId;
    elementi.formBuySell.reset();
    elementi.formBuySell.stato.value = "da-vendere";
    elementi.buySellFormTitle.textContent = "Nuovo acquisto";
    elementi.buySellSubmit.textContent = "Aggiungi oggetto";
    elementi.buySellCancel.style.display = "none";
  }
  aggiornaRiepilogoBuySell();
};


const renderGuadagni = () => {
  if (!elementi.listaGuadagni) return;
  const mesi = new Map();
  state.promemoria
    .filter((p) => p.statoLavoro === "consegnato" && p.pagato)
    .forEach((p) => {
      const data = p.dataPagamento || p.dataConsegna || p.data || "";
      const mese = String(data).slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(mese)) return;
      const voce = mesi.get(mese) || { mese, utile: 0, lavori: 0 };
      voce.utile += (p.prezzoCliente || 0) - (p.costoPezzi || 0);
      voce.lavori += 1;
      mesi.set(mese, voce);
    });

  const voci = Array.from(mesi.values()).sort((a, b) => b.mese.localeCompare(a.mese));
  const meseCorrente = new Date().toISOString().slice(0, 7);
  elementi.utileMeseCorrente.textContent = formatCurrency(
    mesi.get(meseCorrente)?.utile || 0
  );
  elementi.utileTotale.textContent = formatCurrency(
    voci.reduce((acc, voce) => acc + voce.utile, 0)
  );

  if (voci.length === 0) {
    elementi.listaGuadagni.innerHTML =
      '<p class="item-meta">Nessun utile ancora: comparirà quando un lavoro sarà consegnato e pagato.</p>';
    return;
  }

  const massimo = Math.max(...voci.map((voce) => Math.abs(voce.utile)), 1);
  elementi.listaGuadagni.innerHTML = voci
    .map((voce) => {
      const [anno, mese] = voce.mese.split("-");
      const etichetta = new Intl.DateTimeFormat("it-IT", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(Number(anno), Number(mese) - 1, 1)));
      const larghezza = Math.max(4, Math.round((Math.abs(voce.utile) / massimo) * 100));
      return `
        <div class="profit-row">
          <div class="item-header">
            <div>
              <div class="item-title">${escapeHtml(etichetta)}</div>
              <div class="item-meta">${voce.lavori} ${voce.lavori === 1 ? "lavoro" : "lavori"}</div>
            </div>
            <strong class="${voce.utile < 0 ? "profit-negative" : "profit-positive"}">${formatCurrency(voce.utile)}</strong>
          </div>
          <div class="profit-bar"><span style="width:${larghezza}%"></span></div>
        </div>`;
    })
    .join("");
};

const renderLavoriFatti = () => {
  if (!elementi.listaLavoriFatti) return;
  elementi.listaLavoriFatti.innerHTML = "";
  const fatti = state.promemoria
    .filter((p) => p.statoLavoro === "consegnato")
    .slice()
    .sort((a, b) =>
      String(b.dataPagamento || b.dataConsegna || b.data || "").localeCompare(
        String(a.dataPagamento || a.dataConsegna || a.data || "")
      )
    );
  if (fatti.length === 0) {
    elementi.listaLavoriFatti.innerHTML =
      '<p class="item-meta">Nessun lavoro fatto ancora.</p>';
    return;
  }
  fatti.forEach((p) => elementi.listaLavoriFatti.appendChild(creaSchedaLavoro(p)));
};

const aggiornaUI = (forza = false) => {
  calcolaTotali();
  renderDaFare();
  renderPromemoria(forza);
  renderBuySell();
  renderGuadagni();
  renderLavoriFatti();
};

const setPromemoriaEditMode = (item) => {
  if (item) {
    normalizzaPromemoria(item);
    elementi.formPromemoria.dataset.editId = item.id;
    elementi.formPromemoria.data.value = item.data || "";
    elementi.formPromemoria.scadenza.value = item.scadenza || "";
    elementi.formPromemoria.dispositivo.value = item.dispositivo || "";
    elementi.formPromemoria.intervento.value = item.intervento || "";
    elementi.formPromemoria.nome.value = item.nome || "";
    elementi.formPromemoria.cognome.value = item.cognome || "";
    elementi.formPromemoria.statoLavoro.value = item.statoLavoro;
    elementi.formPromemoria.pagato.value = item.pagato ? "si" : "no";
    elementi.formPromemoria.costoPezzi.value = item.costoPezzi ?? 0;
    elementi.formPromemoria.prezzoCliente.value = item.prezzoCliente ?? 0;
    elementi.formPromemoria.prossimaAzione.value = item.prossimaAzione || "";
    elementi.formPromemoria.note.value = item.note || "";
    elementi.formTitle.textContent = "Modifica lavoro";
    elementi.promemoriaSubmit.textContent = "Salva modifiche";
    elementi.promemoriaCancel.style.display = "inline-flex";
    return;
  }

  delete elementi.formPromemoria.dataset.editId;
  elementi.formPromemoria.reset();
  elementi.formPromemoria.data.value = new Date().toISOString().slice(0, 10);
  elementi.formPromemoria.statoLavoro.value = "in-lavorazione";
  elementi.formPromemoria.pagato.value = "no";
  elementi.formTitle.textContent = "Nuovo lavoro";
  elementi.promemoriaSubmit.textContent = "Aggiungi lavoro";
  elementi.promemoriaCancel.style.display = "none";
};

elementi.formPromemoria.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const editId = event.target.dataset.editId;
  const payload = {
    data: formData.get("data"),
    scadenza: formData.get("scadenza") || "",
    dispositivo: formData.get("dispositivo"),
    intervento: formData.get("intervento"),
    nome: formData.get("nome"),
    cognome: formData.get("cognome"),
    statoLavoro: formData.get("statoLavoro"),
    pagato: formData.get("pagato") === "si",
    costoPezzi: Number(formData.get("costoPezzi")) || 0,
    prezzoCliente: Number(formData.get("prezzoCliente")) || 0,
    prossimaAzione: formData.get("prossimaAzione") || "",
    statoVerificato: true,
    note: formData.get("note") || "",
    updatedAt: Date.now(),
  };

  const esistente = editId
    ? state.promemoria.find((p) => p.id === editId)
    : null;
  payload.notaFatta = Boolean(
    esistente && esistente.note === payload.note && esistente.notaFatta
  );
  if (bloccaChiusuraPerNota(payload, payload.statoLavoro)) return;

  if (esistente) {
    Object.assign(esistente, payload);
  } else {
    state.promemoria.push({ id: crypto.randomUUID(), ...payload });
  }
  normalizzaTutti();
  setPromemoriaEditMode(null);
  aggiornaUI();
  scheduleUpload();
  cambiaTab(payload.statoLavoro === "consegnato" ? "guadagni" : "promemoria");
});

elementi.promemoriaCancel.addEventListener("click", () => {
  setPromemoriaEditMode(null);
  cambiaTab("promemoria");
});
document.getElementById("nuovo-lavoro-btn")?.addEventListener("click", () => {
  setPromemoriaEditMode(null);
  cambiaTab("nuovo-lavoro");
});
elementi.filterNonPagati?.addEventListener("change", renderPromemoria);
elementi.filterStato?.addEventListener("change", renderPromemoria);
elementi.filterRicerca?.addEventListener("input", renderPromemoria);

elementi.aggiungiRicambio?.addEventListener("click", () => {
  const row = aggiungiRigaRicambio();
  row.querySelector("[name=ricambioNome]").focus();
});
elementi.formBuySell?.addEventListener("input", aggiornaRiepilogoBuySell);
elementi.buySellCancel?.addEventListener("click", () => setBuySellEditMode(null));
elementi.formBuySell?.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const editId = event.target.dataset.editId;
  const esistente = editId ? state.trades.find((t) => t.id === editId) : null;
  const payload = {
    tipo: "buy-sell",
    oggetto: String(formData.get("oggetto") || "").trim(),
    prezzoAcquisto: Number(formData.get("prezzoAcquisto")) || 0,
    prezzoRivendita: Number(formData.get("prezzoRivendita")) || 0,
    stato: formData.get("stato") === "venduto" ? "venduto" : "da-vendere",
    ricambi: leggiRicambiForm().filter((r) => r.nome || r.costo > 0),
    updatedAt: Date.now(),
  };
  payload.dataVendita =
    payload.stato === "venduto"
      ? esistente?.dataVendita || new Date().toISOString().slice(0, 10)
      : "";
  if (esistente) {
    Object.assign(esistente, payload);
  } else {
    state.trades.push({ id: crypto.randomUUID(), ...payload });
  }
  normalizzaTutti();
  setBuySellEditMode(null);
  aggiornaUI(true);
  scheduleUpload();
});

const cambiaTab = (nome) => {
  elementi.tabs.forEach((t) => {
    t.classList.toggle("is-active", t.dataset.tab === nome);
    t.setAttribute("aria-selected", t.dataset.tab === nome ? "true" : "false");
  });
  elementi.panels.forEach((panel) =>
    panel.classList.toggle("is-active", panel.id === nome)
  );
  window.scrollTo({ top: 0, behavior: "smooth" });
};

elementi.tabs.forEach((tab) => {
  tab.addEventListener("click", () => cambiaTab(tab.dataset.tab));
});

const normalizeItem = (item) => ({ ...item, updatedAt: item.updatedAt || 0 });

const applyTombstones = (items, tombstones = []) => {
  const deletedMap = new Map(tombstones.map((t) => [t.id, t.deletedAt || 0]));
  return items.filter((item) => {
    const deletedAt = deletedMap.get(item.id);
    return !deletedAt || (item.updatedAt || 0) > deletedAt;
  });
};

const mergeById = (localItems = [], cloudItems = [], tombstones = []) => {
  const map = new Map();
  localItems.forEach((item) => map.set(item.id, normalizeItem(item)));
  cloudItems.forEach((item) => {
    const normalized = normalizeItem(item);
    const existing = map.get(normalized.id);
    if (!existing || normalized.updatedAt > existing.updatedAt) {
      map.set(normalized.id, normalized);
    }
  });
  return applyTombstones(Array.from(map.values()), tombstones);
};

const mergeTombstones = (localTombstones = [], cloudTombstones = []) => {
  const map = new Map();
  [...localTombstones, ...cloudTombstones].forEach((t) => {
    const existing = map.get(t.id);
    if (!existing || (t.deletedAt || 0) > existing.deletedAt) {
      map.set(t.id, { id: t.id, deletedAt: t.deletedAt || 0 });
    }
  });
  return Array.from(map.values());
};

const getLocalUpdatedAt = () => {
  const items = [
    ...state.investimenti,
    ...state.trades,
    ...state.promemoria,
    ...state.valoriMensili,
  ];
  const deletes = [
    ...deletedState.investimenti,
    ...deletedState.trades,
    ...deletedState.promemoria,
    ...deletedState.valoriMensili,
  ];
  return Math.max(
    0,
    ...items.map((item) => item.updatedAt || 0),
    ...deletes.map((item) => item.deletedAt || 0)
  );
};

const hasLocalData = () =>
  state.investimenti.length > 0 ||
  state.trades.length > 0 ||
  state.promemoria.length > 0 ||
  state.valoriMensili.length > 0;

const isCloudEmpty = (payload) => {
  if (!payload) return true;
  const deleted = payload.deleted || {};
  return (
    (payload.investimenti?.length || 0) === 0 &&
    (payload.trades?.length || 0) === 0 &&
    (payload.promemoria?.length || 0) === 0 &&
    (payload.valoriMensili?.length || 0) === 0 &&
    Object.values(deleted).every((items) => !items?.length)
  );
};

const unisciDatiCloud = (cloudData) => {
  const cloudDeleted = cloudData.deleted || {};
  ["investimenti", "trades", "promemoria", "valoriMensili"].forEach((key) => {
    deletedState[key] = mergeTombstones(deletedState[key], cloudDeleted[key] || []);
    state[key] = mergeById(state[key], cloudData[key] || [], deletedState[key]);
  });
  normalizzaTutti();
};

const uploadToCloud = async () => {
  if (!autenticato) return;
  if (!navigator.onLine) {
    setSyncStatus("Senza rete");
    return;
  }
  normalizzaTutti();
  setSyncStatus("Caricamento in corso...");
  const payload = {
    investimenti: state.investimenti,
    trades: state.trades,
    promemoria: state.promemoria,
    valoriMensili: state.valoriMensili,
    deleted: deletedState,
    updatedAt: Date.now(),
  };

  const response = await fetch(`/api/sync?key=${encodeURIComponent(getSyncKey())}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (response.status === 401) {
    mostraLogin();
    return;
  }
  if (response.status === 409) {
    const conflict = await response.json();
    if (conflict.data) unisciDatiCloud(conflict.data);
    lastCloudUpdatedAt = conflict.updatedAt || lastCloudUpdatedAt;
    aggiornaUI();
    setSyncStatus("Dati uniti dal cloud");
    scheduleUpload();
    return;
  }
  if (!response.ok) {
    setSyncStatus("Errore upload");
    return;
  }
  lastCloudUpdatedAt = payload.updatedAt;
  setSyncStatus("Sincronizzato");
};

const downloadFromCloud = async () => {
  if (!autenticato) return;
  if (staInteragendo()) return;
  if (!navigator.onLine) {
    setSyncStatus("Senza rete");
    return;
  }
  if (getLocalUpdatedAt() > lastCloudUpdatedAt && hasLocalData()) {
    setSyncStatus("Upload in coda");
    scheduleUpload();
    return;
  }

  setSyncStatus("Download in corso...");
  const response = await fetch(`/api/sync?key=${encodeURIComponent(getSyncKey())}`, {
    cache: "no-store",
  });
  if (response.status === 401) {
    mostraLogin();
    return;
  }
  if (!response.ok) {
    setSyncStatus("Errore download");
    return;
  }

  const data = await response.json();
  if (!data?.data) {
    setSyncStatus(hasLocalData() ? "Upload in coda" : "Nessun dato nel cloud");
    if (hasLocalData()) scheduleUpload();
    return;
  }
  if (isCloudEmpty(data.data)) {
    if (hasLocalData()) {
      setSyncStatus("Cloud vuoto: conservo i dati locali");
      scheduleUpload();
    } else {
      setSyncStatus("Nessun lavoro salvato");
    }
    return;
  }

  lastCloudUpdatedAt = data.updatedAt || lastCloudUpdatedAt;
  const prima = JSON.stringify(state);
  unisciDatiCloud(data.data);
  const cambiato = JSON.stringify(state) !== prima;
  if (cambiato) aggiornaUI();
  setSyncStatus("Sincronizzato");
};

const scheduleUpload = (() => {
  let timerId;
  return () => {
    if (timerId) clearTimeout(timerId);
    timerId = setTimeout(() => {
      uploadToCloud().catch(() => setSyncStatus("Errore upload"));
    }, 1200);
  };
})();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

window.addEventListener("online", () => {
  setSyncStatus("Connesso");
  downloadFromCloud().catch(() => setSyncStatus("Errore download"));
});
window.addEventListener("offline", () => setSyncStatus("Senza rete"));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    downloadFromCloud().catch(() => setSyncStatus("Errore download"));
  }
});

setPromemoriaEditMode(null);
setBuySellEditMode(null);
aggiornaUI();
setSyncStatus(navigator.onLine ? "Connesso" : "Senza rete");

document.getElementById("login-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const errorEl = document.getElementById("login-error");
  const submitEl = document.getElementById("login-submit");
  errorEl.textContent = "";
  submitEl.disabled = true;
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: formData.get("username"),
        password: formData.get("password"),
      }),
      cache: "no-store",
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      errorEl.textContent = data.error || "Accesso non riuscito";
      return;
    }
    autenticato = true;
    mostraApp();
    downloadFromCloud().catch(() => setSyncStatus("Errore download"));
  } catch {
    errorEl.textContent = "Errore di rete. Riprova.";
  } finally {
    submitEl.disabled = false;
  }
});

fetch("/api/login", { cache: "no-store" })
  .then((response) => response.json())
  .then((data) => {
    if (data.authenticated) {
      autenticato = true;
      mostraApp();
      downloadFromCloud().catch(() => setSyncStatus("Errore download"));
    } else {
      mostraLogin();
    }
  })
  .catch(() => mostraLogin());
setInterval(() => {
  downloadFromCloud().catch(() => setSyncStatus("Errore download"));
}, 30000);
