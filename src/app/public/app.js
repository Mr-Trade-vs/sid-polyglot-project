const $ = (selector) => document.querySelector(selector);
const state = { user: null, profiles: [], profile: null, page: 1, search: {}, currentSession: null, tickTimer: null, tickPending: false };

async function api(url, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const response = await fetch(url, { credentials: "same-origin", ...options, headers });
  if (response.status === 204) return null;
  const type = response.headers.get("content-type") || "";
  const payload = type.includes("application/json") ? await response.json() : null;
  if (!response.ok) throw new Error(payload?.error || `Error HTTP ${response.status}`);
  return payload;
}

function showNotice(message, error = false) {
  const notice = $("#notice");
  notice.textContent = message;
  notice.classList.toggle("error", error);
  notice.classList.remove("hidden");
  window.clearTimeout(showNotice.timer);
  showNotice.timer = window.setTimeout(() => notice.classList.add("hidden"), 6500);
}

function clearNode(node) { while (node.firstChild) node.removeChild(node.firstChild); }
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(label, className, handler, data = {}) {
  const node = el("button", `button ${className}`, label);
  node.type = "button";
  node.addEventListener("click", handler);
  Object.entries(data).forEach(([key, value]) => { node.dataset[key] = value ?? ""; });
  return node;
}
function durationText(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(value / 3600)).padStart(2, "0")}:${String(Math.floor(value % 3600 / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}
function contentName(item) { return item?.content?.title || item?.title || "Contenido sin título"; }
function selectedProfileId() { return state.profile?.profile_id; }
function profilePath(path) { return `/api/client/profiles/${encodeURIComponent(selectedProfileId())}${path}`; }

async function checkHealth() {
  const badge = $("#health");
  try {
    const result = await api("/health");
    badge.textContent = `Oracle ${result.services.oracle} · MongoDB ${result.services.mongodb}`;
    badge.className = "health ok";
  } catch (error) {
    badge.textContent = "Servicios no disponibles";
    badge.className = "health error";
  }
}

function setAuthView(authed) {
  $("#auth-view").classList.toggle("hidden", authed);
  $("#app-view").classList.toggle("hidden", !authed);
  $("#logout").classList.toggle("hidden", !authed);
  $("#identity").textContent = authed ? state.user?.name || state.user?.email || "Cuenta activa" : "";
}

async function onLogin(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const result = await api("/api/auth/client/login", { method: "POST", body: JSON.stringify(values) });
    state.user = result.user;
    await loadDashboard();
  } catch (error) { showAuthError(error); }
}

async function onRegister(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const result = await api("/api/auth/register", { method: "POST", body: JSON.stringify(values) });
    state.user = result.user;
    await loadDashboard();
  } catch (error) { showAuthError(error); }
}

async function onAdminLogin(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const result = await api("/api/auth/admin/login", { method: "POST", body: JSON.stringify(values) });
    state.user = result.user;
    await loadDashboard();
  } catch (error) { showAuthError(error); }
}

function showAuthError(error) {
  const box = $("#auth-view").querySelector(".auth-panel");
  let message = box.querySelector(".auth-error");
  if (!message) { message = el("p", "notice error auth-error"); box.append(message); }
  message.textContent = error.message;
}

async function loadDashboard() {
  setAuthView(true);
  if (state.user?.role === "admin") {
    $("#admin-view").classList.remove("hidden");
    $("#client-view").classList.add("hidden");
    setContentFormMode(null);
    await loadAdminCatalog();
    return;
  }
  $("#admin-view").classList.add("hidden");
  $("#client-view").classList.remove("hidden");
  try {
    const [plans, subscriptions, profiles] = await Promise.all([
      api("/api/client/plans"), api("/api/client/subscriptions"), api("/api/client/profiles")
    ]);
    renderPlans(plans.plans);
    renderSubscriptions(subscriptions.subscriptions);
    state.profiles = profiles.profiles;
    renderProfiles();
    if (state.profile) await loadProfileViews();
  } catch (error) { showNotice(error.message, true); }
}

function renderPlans(plans) {
  const select = $("#plan-select");
  clearNode(select);
  if (!plans.length) { select.append(el("option", "", "No hay planes")); return; }
  for (const plan of plans) {
    const option = el("option", "", `${plan.name} · $${Number(plan.price).toLocaleString("es-CO")} · ${plan.max_profiles} perfiles`);
    option.value = plan.plan_id;
    select.append(option);
  }
}

function renderSubscriptions(subscriptions) {
  const node = $("#subscription-list");
  clearNode(node);
  if (!subscriptions.length) { node.textContent = "Aún no hay suscripciones. Contrata un plan para comenzar."; return; }
  for (const subscription of subscriptions.slice(0, 5)) {
    const chip = el("span", "subscription-chip", `${subscription.plan_name} · ${subscription.status} · ${new Date(subscription.starts_at).toLocaleDateString("es-CO")}`);
    node.append(chip);
  }
}

function renderProfiles() {
  const picker = $("#profile-select");
  const previous = state.profile?.profile_id;
  clearNode(picker);
  picker.append(new Option(state.profiles.length ? "Selecciona un perfil" : "Crea un perfil", ""));
  for (const profile of state.profiles) {
    if (!profile.is_active) continue;
    picker.append(new Option(`${profile.name} · ${profile.max_age_rating}+`, profile.profile_id));
  }
  if (previous && state.profiles.some((item) => item.profile_id === previous && item.is_active)) picker.value = String(previous);
  else if (state.profiles.find((item) => item.is_active)) picker.value = String(state.profiles.find((item) => item.is_active).profile_id);
  state.profile = state.profiles.find((item) => String(item.profile_id) === picker.value) || null;

  const list = $("#profiles");
  clearNode(list);
  if (!state.profiles.length) list.textContent = "Crea un perfil para personalizar la clasificación.";
  for (const profile of state.profiles) {
    const row = el("div", "list-row");
    const info = el("div", "list-row-main");
    info.append(el("strong", "", profile.name), el("span", "", `${profile.max_age_rating}+ · ${profile.is_active ? "Activo" : "Inactivo"}`));
    row.append(info, button(profile.is_active ? "Desactivar" : "Activar", "button-quiet", () => toggleProfile(profile)));
    list.append(row);
  }
  refreshProfilePanels();
}

async function toggleProfile(profile) {
  try {
    await api(`/api/client/profiles/${profile.profile_id}/status`, { method: "PATCH", body: JSON.stringify({ is_active: !profile.is_active }) });
    const result = await api("/api/client/profiles");
    state.profiles = result.profiles;
    renderProfiles();
    showNotice(`Perfil ${profile.is_active ? "desactivado" : "activado"}.`);
  } catch (error) { showNotice(error.message, true); }
}

function refreshProfilePanels() {
  const enabled = Boolean(state.profile);
  $("#search-form").querySelectorAll("input,select,button").forEach((node) => { node.disabled = !enabled; });
  $("#refresh-list").disabled = !enabled;
  $("#refresh-progress").disabled = !enabled;
  if (enabled) loadProfileViews();
  else {
    $("#catalog").textContent = "Selecciona un perfil activo para cargar el catálogo.";
    $("#my-list").textContent = "Selecciona un perfil.";
    $("#continue-list").textContent = "Selecciona un perfil.";
    $("#catalog-pagination").replaceChildren();
  }
}

async function loadProfileViews() {
  if (!state.profile) return;
  await Promise.all([loadCatalog(), loadMyList(), loadContinueWatching()]);
}

async function loadCatalog() {
  if (!state.profile) return;
  const params = new URLSearchParams({ ...state.search, page: String(state.page), limit: "12" });
  try {
    const result = await api(profilePath(`/catalog?${params}`));
    renderCatalog(result);
  } catch (error) { $("#catalog").textContent = error.message; }
}

function renderCatalog(result) {
  const grid = $("#catalog");
  clearNode(grid);
  grid.className = "card-grid";
  if (!result.items.length) { grid.classList.add("empty-state"); grid.textContent = "No hay títulos disponibles con esos filtros."; }
  for (const item of result.items) grid.append(makeContentCard(item));
  const pagination = $("#catalog-pagination");
  clearNode(pagination);
  const pageCount = Math.max(1, Math.ceil(result.total / result.limit));
  if (pageCount > 1) {
    pagination.append(button("← Anterior", "button-quiet", () => { state.page = Math.max(1, state.page - 1); loadCatalog(); }), el("span", "", `Página ${result.page} de ${pageCount}`), button("Siguiente →", "button-quiet", () => { state.page = Math.min(pageCount, state.page + 1); loadCatalog(); }));
  }
}

function makeContentCard(item) {
  const card = el("article", "content-card");
  const poster = el("div", "poster");
  poster.append(el("span", "", item.type === "movie" ? "Película" : item.type === "series" ? "Serie" : "Documental"));
  const body = el("div", "card-body");
  body.append(el("h3", "", item.title), el("p", "", item.synopsis || ""), el("div", "card-meta", `${item.release_year} · ${item.age_rating}+ · ${(item.genres || []).join(" / ")}`));
  const actions = el("div", "card-actions");
  actions.append(button("Detalles", "button-quiet", () => showContentDetail(item._id)), button("＋ Mi lista", "button-quiet", () => addToList(item._id)));
  if (item.type !== "series") actions.append(button("▶ Ver", "button-primary", () => startPlayback(item._id)));
  body.append(actions);
  card.append(poster, body);
  return card;
}

async function showContentDetail(contentId) {
  try {
    const result = await api(profilePath(`/catalog/${contentId}`));
    const content = result.content;
    const body = $("#detail-body");
    clearNode(body);
    body.append(el("p", "eyebrow", `${content.type.toUpperCase()} · ${content.release_year} · ${content.age_rating}+`), el("h2", "", content.title), el("p", "", content.synopsis || "Sin sinopsis."));
    if (content.type !== "series") body.append(button("▶ Iniciar reproducción", "button-primary", async () => { $("#detail-dialog").close(); await startPlayback(content._id); }));
    if (content.type === "series") {
      const seasons = el("div", "episode-list");
      for (const season of content.seasons || []) {
        seasons.append(el("p", "eyebrow", `TEMPORADA ${season.number} · ${season.description || ""}`));
        for (const episode of season.episodes || []) {
          const row = el("div", "episode-row");
          const info = el("div");
          info.append(el("strong", "", `${episode.number}. ${episode.title}`), el("span", "", `${durationText(episode.duration_sec)} · ${episode.synopsis || ""}`));
          row.append(info, button("▶ Reproducir", "button-primary", async () => { $("#detail-dialog").close(); await startPlayback(content._id, episode.episode_id); }));
          seasons.append(row);
        }
      }
      body.append(seasons);
    }
    $("#detail-dialog").showModal();
  } catch (error) { showNotice(error.message, true); }
}

async function addToList(contentId) {
  try {
    await api(profilePath("/my-list"), { method: "POST", body: JSON.stringify({ content_id: contentId }) });
    showNotice("Título agregado a Mi lista.");
    await loadMyList();
  } catch (error) { showNotice(error.message, true); }
}

async function loadMyList() {
  if (!state.profile) return;
  const list = $("#my-list");
  try {
    const { items } = await api(profilePath("/my-list"));
    clearNode(list);
    if (!items.length) { list.textContent = "Tu lista está vacía."; return; }
    for (const item of items) {
      const row = el("div", "list-row");
      const info = el("div", "list-row-main");
      info.append(el("strong", "", contentName(item)), el("span", "", item.available ? item.content?.type || "Disponible" : "No disponible para este perfil"));
      row.append(info, button("Quitar", "button-quiet", () => removeFromList(item.content_id)));
      list.append(row);
    }
  } catch (error) { list.textContent = error.message; }
}

async function removeFromList(contentId) {
  try { await api(profilePath(`/my-list/${contentId}`), { method: "DELETE" }); await loadMyList(); showNotice("Título quitado de Mi lista."); }
  catch (error) { showNotice(error.message, true); }
}

async function loadContinueWatching() {
  if (!state.profile) return;
  const list = $("#continue-list");
  try {
    const { items } = await api(profilePath("/continue-watching"));
    clearNode(list);
    if (!items.length) { list.textContent = "No hay reproducciones pendientes."; return; }
    for (const item of items) {
      const row = el("div", "list-row");
      const info = el("div", "list-row-main");
      const piece = item.episode_id ? "Episodio" : item.content_type === "series" ? "Serie" : item.content_type;
      info.append(el("strong", "", contentName(item)), el("span", "", `${piece} · ${durationText(item.position_sec)} / ${durationText(item.duration_sec)}`));
      row.append(info, button("▶ Retomar", "button-primary", () => startPlayback(item.content_id, item.episode_id)));
      list.append(row);
    }
  } catch (error) { list.textContent = error.message; }
}

async function startPlayback(contentId, episodeId) {
  const body = { content_id: contentId };
  if (episodeId) body.episode_id = episodeId;
  try {
    const result = await api(profilePath("/playback"), { method: "POST", body: JSON.stringify(body) });
    state.currentSession = result.session;
    const detail = await api(profilePath(`/catalog/${contentId}`));
    const title = detail.content.title;
    const episode = episodeId ? detail.content.seasons.flatMap((season) => season.episodes).find((item) => item.episode_id === episodeId) : null;
    $("#player-title").textContent = episode ? `${title} · ${episode.title}` : title;
    applySession(result.session);
    startTicking();
    showNotice("Reproducción iniciada. Oracle autorizó el perfil y MongoDB validó el contenido.");
    await loadContinueWatching();
  } catch (error) { showNotice(error.message, true); }
}

function applySession(session) {
  state.currentSession = session;
  const controlsEnabled = session.status === "open";
  $("#player-state").textContent = session.status === "closed" ? (session.completed ? "Completado" : "Sesión cerrada") : session.state === "paused" ? "Pausado" : "Reproduciendo";
  $("#player-position").textContent = durationText(session.position_sec);
  $("#player-duration").textContent = durationText(session.duration_sec);
  $("#player-progress").style.width = `${Math.min(100, session.position_sec / session.duration_sec * 100)}%`;
  ["pause", "resume", "advance", "finish", "exit"].forEach((id) => { $("#" + id).disabled = !controlsEnabled; });
  $("#pause").disabled = !controlsEnabled || session.state === "paused";
  $("#resume").disabled = !controlsEnabled || session.state !== "paused";
}

function startTicking() {
  window.clearInterval(state.tickTimer);
  state.tickTimer = window.setInterval(async () => {
    if (!state.currentSession || state.currentSession.status !== "open" || state.currentSession.state === "paused" || state.tickPending) return;
    state.tickPending = true;
    try { await playbackEvent("tick"); } catch { /* the next heartbeat or user action reports the connection error */ }
    finally { state.tickPending = false; }
  }, 10000);
}

async function playbackEvent(action, extra = {}) {
  const session = state.currentSession;
  if (!session) return;
  try {
    const result = await api(profilePath(`/playback/${session.session_id}/events`), { method: "POST", body: JSON.stringify({ action, ...extra }) });
    applySession(result.session);
    if (result.session.status === "closed") window.clearInterval(state.tickTimer);
    await loadContinueWatching();
  } catch (error) { showNotice(error.message, true); throw error; }
}

async function refreshAccount() { await loadDashboard(); showNotice("Datos de cuenta actualizados desde Oracle."); }

$("[data-auth-tab=login]").addEventListener("click", () => switchAuth("login"));
$("[data-auth-tab=register]").addEventListener("click", () => switchAuth("register"));
$("[data-auth-tab=admin]").addEventListener("click", () => switchAuth("admin"));
function switchAuth(mode) {
  document.querySelectorAll("[data-auth-tab]").forEach((tab) => tab.classList.toggle("active", tab.dataset.authTab === mode));
  $("#login-form").classList.toggle("hidden", mode !== "login");
  $("#register-form").classList.toggle("hidden", mode !== "register");
  $("#admin-login-form").classList.toggle("hidden", mode !== "admin");
}
$("#login-form").addEventListener("submit", onLogin);
$("#register-form").addEventListener("submit", onRegister);
$("#admin-login-form").addEventListener("submit", onAdminLogin);
$("#logout").addEventListener("click", async () => {
  try { await api("/api/auth/logout", { method: "POST" }); } catch { /* still clear the local view */ }
  state.user = null; state.profile = null; state.currentSession = null;
  window.clearInterval(state.tickTimer);
  setAuthView(false);
});
$("#profile-select").addEventListener("change", () => {
  state.profile = state.profiles.find((item) => String(item.profile_id) === $("#profile-select").value) || null;
  state.page = 1; state.search = {};
  refreshProfilePanels();
});
$("#profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const values = Object.fromEntries(new FormData(form));
  values.max_age_rating = Number(values.max_age_rating);
  submitButton.disabled = true;
  try {
    await api("/api/client/profiles", { method: "POST", body: JSON.stringify(values) });
    form.reset();
    const result = await api("/api/client/profiles");
    state.profiles = result.profiles;
    renderProfiles();
    showNotice("Perfil creado en Oracle.");
  } catch (error) { showNotice(error.message, true); }
  finally { submitButton.disabled = false; }
});
$("#subscribe").addEventListener("click", () => subscribe(true));
$("#decline-payment").addEventListener("click", () => subscribe(false));
async function subscribe(approved) {
  const planId = Number($("#plan-select").value);
  if (!planId) return showNotice("Selecciona un plan.", true);
  try {
    await api("/api/client/subscriptions", { method: "POST", body: JSON.stringify({ plan_id: planId, payment_approved: approved }) });
    await loadDashboard();
    showNotice("Pago aprobado y suscripción registrada en Oracle.");
  } catch (error) { showNotice(error.message, true); }
}
$("#refresh-account").addEventListener("click", refreshAccount);
$("#profile-form").addEventListener("reset", () => window.setTimeout(() => { $("#profile-form").elements.max_age_rating.value = "18"; }, 0));
$("#search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  state.search = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()));
  state.page = 1;
  loadCatalog();
});
$("#refresh-list").addEventListener("click", loadMyList);
$("#refresh-progress").addEventListener("click", loadContinueWatching);
$("#pause").addEventListener("click", () => playbackEvent("pause"));
$("#resume").addEventListener("click", () => playbackEvent("resume"));
$("#advance").addEventListener("click", () => playbackEvent("advance", { position_sec: Math.min(state.currentSession.duration_sec, state.currentSession.position_sec + 30) }));
$("#finish").addEventListener("click", () => playbackEvent("finish"));
$("#exit").addEventListener("click", () => playbackEvent("exit"));
$("#detail-close").addEventListener("click", () => $("#detail-dialog").close());
$("#detail-dialog").addEventListener("click", (event) => { if (event.target === $("#detail-dialog")) $("#detail-dialog").close(); });

function reportParams(form) {
  const values = Object.fromEntries(new FormData(form));
  return new URLSearchParams(values).toString();
}

async function loadRevenueReport(event) {
  event?.preventDefault();
  const form = $("#revenue-form");
  const params = reportParams(form);
  try {
    const result = await api(`/api/admin/reports/revenue?${params}`);
    const body = $("#revenue-results");
    clearNode(body);
    if (!result.rows.length) {
      const row = el("tr");
      const cell = el("td", "muted", "Sin suscripciones adquiridas en el período.");
      cell.colSpan = 3;
      row.append(cell);
      body.append(row);
      return;
    }
    for (const item of result.rows) {
      const row = el("tr");
      row.append(
        el("td", "", item.plan_name),
        el("td", "", String(item.subscription_count)),
        el("td", "", Number(item.total_income).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 }))
      );
      body.append(row);
    }
  } catch (error) { showNotice(error.message, true); }
}

async function loadConsumptionReport(event) {
  event?.preventDefault();
  const form = $("#consumption-form");
  const params = reportParams(form);
  try {
    const result = await api(`/api/admin/reports/consumption?${params}`);
    const body = $("#consumption-results");
    clearNode(body);
    if (!result.rows.length) {
      const row = el("tr");
      const cell = el("td", "muted", "Sin consumo en el período.");
      cell.colSpan = 4;
      row.append(cell);
      body.append(row);
      return;
    }
    for (const item of result.rows) {
      const row = el("tr");
      row.append(
        el("td", "", item.plan_name || `Plan ${item.plan_id}`),
        el("td", "", item.content_type),
        el("td", "", Number(item.watched_minutes).toLocaleString("es-CO", { maximumFractionDigits: 2 })),
        el("td", "", String(item.profile_count))
      );
      body.append(row);
    }
  } catch (error) { showNotice(error.message, true); }
}

function downloadReport(url, form) {
  const params = reportParams(form);
  const anchor = document.createElement("a");
  anchor.href = `${url}?${params}`;
  anchor.download = "";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

function commaList(value) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function jsonArrayField(form, fieldName, label) {
  const value = form.elements[fieldName].value.trim();
  if (!value) return [];
  let parsed;
  try { parsed = JSON.parse(value); }
  catch { throw new Error(`${label} debe contener JSON válido.`); }
  if (!Array.isArray(parsed)) throw new Error(`${label} debe ser una lista JSON.`);
  return parsed;
}

function setContentTypeFields() {
  const type = $("#admin-content-form").elements.type.value;
  document.querySelectorAll("[data-content-fields]").forEach((section) => {
    const active = section.dataset.contentFields === type;
    section.classList.toggle("hidden", !active);
    section.querySelectorAll("input,textarea,select").forEach((field) => {
      field.disabled = !active;
      field.required = active && ["duration_sec", "cast_json", "seasons_json"].includes(field.name);
    });
  });
}

function setContentFormMode(content) {
  const form = $("#admin-content-form");
  form.reset();
  $("#admin-content-id").value = content?._id || "";
  const values = content || {};
  form.elements.type.value = values.type || "movie";
  form.elements.title.value = values.title || "";
  form.elements.release_year.value = values.release_year ?? "";
  form.elements.age_rating.value = values.age_rating ?? "0";
  form.elements.synopsis.value = values.synopsis || "";
  form.elements.genres.value = (values.genres || []).join(", ");
  form.elements.production_countries.value = (values.production_countries || []).join(", ");
  form.elements.audio_languages.value = (values.audio_languages || []).join(", ");
  form.elements.subtitle_languages.value = (values.subtitle_languages || []).join(", ");
  form.elements.cover_url.value = values.cover_url || "";
  form.querySelectorAll("[data-content-fields] [name=duration_sec]").forEach((field) => {
    field.value = values.duration_sec ?? "";
  });
  const activeSection = form.querySelector(`[data-content-fields="${form.elements.type.value}"]`);
  if (activeSection) {
    const directors = activeSection.querySelector("[name=directors]");
    if (directors) directors.value = (values.directors || []).join(", ");
    const topics = activeSection.querySelector("[name=topics]");
    if (topics) topics.value = (values.topics || []).join(", ");
    const cast = activeSection.querySelector("[name=cast_json]");
    if (cast) cast.value = JSON.stringify(values.cast || [], null, 2);
    const seasons = activeSection.querySelector("[name=seasons_json]");
    if (seasons) seasons.value = JSON.stringify(values.seasons || [], null, 2);
  }
  form.elements.interviewees_json.value = JSON.stringify(values.interviewees || [], null, 2);
  form.elements.sources_json.value = JSON.stringify(values.sources || [], null, 2);
  $("#content-form-title").textContent = content ? "Editar contenido" : "Registrar contenido";
  $("#save-admin-content").textContent = content ? "Guardar cambios" : "Guardar como borrador";
  $("#cancel-content-edit").classList.toggle("hidden", !content);
  setContentTypeFields();
  if (content) $("#admin-content-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

function adminContentPayload(form) {
  const type = form.elements.type.value;
  const content = {
    type,
    title: form.elements.title.value,
    synopsis: form.elements.synopsis.value,
    release_year: Number(form.elements.release_year.value),
    age_rating: Number(form.elements.age_rating.value),
    genres: commaList(form.elements.genres.value),
    production_countries: commaList(form.elements.production_countries.value),
    audio_languages: commaList(form.elements.audio_languages.value),
    subtitle_languages: commaList(form.elements.subtitle_languages.value),
    cover_url: form.elements.cover_url.value,
    interviewees: jsonArrayField(form, "interviewees_json", "Entrevistados"),
    sources: jsonArrayField(form, "sources_json", "Fuentes")
  };
  const typeSection = form.querySelector(`[data-content-fields="${type}"]`);
  if (type === "series") {
    content.seasons = jsonArrayField(form, "seasons_json", "Temporadas y episodios");
  } else {
    content.duration_sec = Number(typeSection.querySelector("[name=duration_sec]").value);
    content.directors = commaList(typeSection.querySelector("[name=directors]").value);
    if (type === "movie") content.cast = jsonArrayField(form, "cast_json", "Reparto");
    if (type === "documentary") content.topics = commaList(typeSection.querySelector("[name=topics]").value);
  }
  return content;
}

function contentTypeName(type) {
  return { movie: "Película", series: "Serie", documentary: "Documental" }[type] || type;
}

function contentStatusName(status) {
  return { draft: "Borrador", published: "Publicado", retired: "Retirado" }[status] || status;
}

async function loadAdminCatalog() {
  const list = $("#admin-catalog-list");
  try {
    const result = await api("/api/admin/catalog");
    clearNode(list);
    list.classList.remove("muted");
    if (!result.contents.length) {
      list.classList.add("muted");
      list.textContent = "Aún no hay contenidos en el catálogo.";
      return;
    }
    for (const content of result.contents) {
      const row = el("div", "list-row catalog-admin-row");
      const info = el("div", "list-row-main");
      info.append(
        el("strong", "", content.title),
        el("span", "", `${contentTypeName(content.type)} · ${contentStatusName(content.status)} · ${content.release_year}`)
      );
      const actions = el("div", "catalog-admin-actions");
      actions.append(button("Editar", "button-quiet", () => setContentFormMode(content)));
      if (content.status !== "published") {
        actions.append(button("Publicar", "button-primary", () => changeContentStatus(content, "publish")));
      }
      if (content.status !== "retired") {
        actions.append(button("Retirar", "button-quiet", () => changeContentStatus(content, "retire")));
      }
      row.append(info, actions);
      list.append(row);
    }
  } catch (error) {
    list.textContent = error.message;
    showNotice(error.message, true);
  }
}

async function changeContentStatus(content, action) {
  try {
    await api(`/api/admin/catalog/${encodeURIComponent(content._id)}/${action}`, { method: "PATCH" });
    await loadAdminCatalog();
    showNotice(`Contenido ${action === "publish" ? "publicado" : "retirado"}.`);
  } catch (error) { showNotice(error.message, true); }
}

async function saveAdminContent(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const contentId = $("#admin-content-id").value;
  const submit = $("#save-admin-content");
  let content;
  try {
    content = adminContentPayload(form);
  } catch (error) {
    showNotice(error.message, true);
    return;
  }

  submit.disabled = true;
  try {
    await api(contentId ? `/api/admin/catalog/${encodeURIComponent(contentId)}` : "/api/admin/catalog", {
      method: contentId ? "PUT" : "POST",
      body: JSON.stringify(content)
    });
    setContentFormMode(null);
    await loadAdminCatalog();
    showNotice(contentId ? "Contenido actualizado." : "Contenido guardado como borrador.");
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    submit.disabled = false;
  }
}

$("#revenue-form").addEventListener("submit", loadRevenueReport);
$("#consumption-form").addEventListener("submit", loadConsumptionReport);
$("#revenue-csv").addEventListener("click", () => downloadReport("/api/admin/reports/revenue.csv", $("#revenue-form")));
$("#consumption-csv").addEventListener("click", () => downloadReport("/api/admin/reports/consumption.csv", $("#consumption-form")));
$("#refresh-admin-catalog").addEventListener("click", loadAdminCatalog);
$("#admin-content-form").addEventListener("submit", saveAdminContent);
$("#admin-content-form").elements.type.addEventListener("change", setContentTypeFields);
$("#cancel-content-edit").addEventListener("click", () => setContentFormMode(null));

async function initialize() {
  await checkHealth();
  try {
    const result = await api("/api/auth/me");
    state.user = result.user;
    await loadDashboard();
  } catch { setAuthView(false); }
}
initialize();
