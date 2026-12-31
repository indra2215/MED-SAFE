import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  collection,
  doc,
  getFirestore,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { app, auth } from "./script.js";
import {
  clearActiveProfile,
  getActiveProfile,
  isDemoSession,
  MEDICATION_IDS,
  renderActiveProfileIndicator,
  setActiveProfile,
} from "./profile-session.js";

const db = getFirestore(app);
const limit = MEDICATION_IDS.length;
const loadTimeoutMs = 10_000;
const loadErrorMessage = "We couldn't load your medicines. Check your internet connection and try again.";
const limitMessage = `This profile already has the maximum of ${limit} medications.`;
const duplicateMessage = "This medicine is already on the list.";
const changedMessage = "This medication changed in another tab. Review the list and try again.";
const textFields = [
  ["name", "Drug name"],
  ["strength", "Strength"],
  ["form", "Form"],
  ["dose", "Dose"],
  ["frequency", "Frequency"],
  ["prescribedBy", "Prescribed by"],
  ["purpose", "Purpose"],
  ["notes", "Notes"],
];
const dateFields = [["startDate", "Start date"], ["endDate", "End date"]];

const byId = (id) => document.getElementById(id);
const addButton = byId("addMedication");
const dialog = byId("medicationDialog");
const form = byId("medicationForm");
const formError = byId("medicationFormError");
const saveButton = byId("saveMedication");
const cancelButton = byId("cancelMedication");
const nameInput = byId("medicationName");
const search = byId("medicationSearch");
const past = byId("pastMedications");
const status = byId("medicationStatus");
const loading = byId("medicationLoading");
const lists = byId("medicationLists");
const pageError = byId("medicationError");
const indicator = byId("activeProfileIndicator");
const retryButton = document.createElement("button");
retryButton.type = "button";
retryButton.className = "btn btn-outline btn-sm hidden";
retryButton.textContent = "Try again";
pageError.after(retryButton);

let medicationCollection;
let medications = [];
let editing;
let editorTrigger;
let busy = false;
let cancelMedicationLoad;

function setMessage(element, message) {
  element.textContent = message;
  element.classList.toggle("hidden", !message);
}

function dateValue(value) {
  if (typeof value === "string") return value;
  return value?.toDate?.().toISOString().slice(0, 10) ?? "";
}

function todayValue() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isActive(medication, today) {
  const end = dateValue(medication.endDate);
  return medication.active === true && (!end || end >= today);
}

function normalize(value) {
  return String(value ?? "").trim().toLowerCase();
}

function hasDuplicate(name, exceptId) {
  const normalized = normalize(name);
  const today = todayValue();
  return normalized && medications.some((medication) =>
    medication.id !== exceptId &&
    isActive(medication, today) &&
    normalize(medication.name) === normalized
  );
}

function updateDuplicateWarning() {
  byId("duplicateMedicationWarning").textContent = hasDuplicate(nameInput.value, editing?.id)
    ? duplicateMessage
    : "";
}

function createElement(tag, value, className = "") {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
}

function renderCard(medication) {
  const item = createElement("li", "", "medication-card");
  const name = medication.name || "Unnamed medication";
  const details = createElement("dl", "", "medication-details");
  for (const [field, label] of [...textFields.slice(1), ...dateFields]) {
    const value = field.endsWith("Date") ? dateValue(medication[field]) : medication[field];
    if (value) details.append(createElement("dt", label), createElement("dd", value));
  }

  const actions = createElement("div", "", "medication-actions");
  for (const [label, handler] of [["Edit", openEditor], ["Delete", removeMedication]]) {
    const button = createElement("button", label, "btn btn-outline btn-sm");
    button.type = "button";
    button.dataset.medicationId = medication.id;
    button.dataset.action = label;
    button.setAttribute("aria-label", `${label} ${name}`);
    button.addEventListener("click", () => handler(medication));
    actions.append(button);
  }
  item.append(createElement("h3", name), details, actions);
  return item;
}

function restoreListFocus(previous) {
  if (lists.classList.contains("hidden")) return;
  const replacement = [...lists.querySelectorAll("button")].find((button) =>
    button.dataset.medicationId === previous?.dataset.medicationId &&
    button.dataset.action === previous?.dataset.action &&
    (!button.closest("details") || past.open)
  );
  (replacement || (addButton.disabled ? search : addButton)).focus();
}

function renderList() {
  const focused = document.activeElement;
  const query = normalize(search.value);
  const activeCards = [];
  const pastCards = [];
  const today = todayValue();
  const sorted = [...medications].sort((a, b) =>
    String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { sensitivity: "base" })
  );
  for (const medication of sorted) {
    if (query && !textFields.some(([field]) => normalize(medication[field]).includes(query))) continue;
    const cards = isActive(medication, today) ? activeCards : pastCards;
    cards.push(renderCard(medication));
  }
  byId("activeMedicationList").replaceChildren(...activeCards);
  byId("pastMedicationList").replaceChildren(...pastCards);
  byId("currentMedications").classList.toggle("hidden", !activeCards.length);
  byId("pastMedicationTitle").textContent = `Past medications (${pastCards.length})`;
  past.classList.toggle("hidden", !pastCards.length);
  addButton.disabled = medications.length >= limit;
  byId("medicationCount").textContent = `${medications.length} / ${limit} medications`;

  let emptyMessage = "";
  if (!activeCards.length && !pastCards.length) {
    emptyMessage = query ? "No medications match your search." : "No medications added yet.";
  }
  setMessage(byId("medicationEmpty"), emptyMessage);
  if (focused?.dataset.medicationId || (focused === addButton && addButton.disabled)) {
    restoreListFocus(focused);
  }
}

function openEditor(medication = null) {
  if (!medicationCollection || busy) return;
  editorTrigger = document.activeElement;
  editing = medication;
  form.reset();
  setMessage(formError, "");
  nameInput.setCustomValidity("");
  byId("medicationEnd").setCustomValidity("");
  byId("medicationDialogTitle").textContent = medication ? "Edit medication" : "Add medication";
  if (medication) {
    for (const [field] of textFields) form.elements.namedItem(field).value = medication[field] ?? "";
    for (const [field] of dateFields) form.elements.namedItem(field).value = dateValue(medication[field]);
    form.elements.namedItem("active").checked = medication.active === true;
  }
  updateDuplicateWarning();
  dialog.showModal();
}

function setBusy(value) {
  busy = value;
  saveButton.disabled = value;
  cancelButton.disabled = value;
}

function readMedication() {
  const values = new FormData(form);
  const name = values.get("name").trim();
  const start = values.get("startDate");
  const end = values.get("endDate");
  nameInput.setCustomValidity(name ? "" : "Enter a drug name.");
  byId("medicationEnd").setCustomValidity(end && end < start ? "End date cannot be before start date." : "");
  if (!form.reportValidity()) return null;

  // Store calendar dates as midnight UTC so the selected day survives timezone changes.
  const fields = Object.fromEntries(textFields.map(([field]) => [field, values.get(field).trim()]));
  return {
    ...fields,
    startDate: new Date(`${start}T00:00:00Z`),
    endDate: end ? new Date(`${end}T00:00:00Z`) : null,
    active: values.has("active"),
    updatedAt: serverTimestamp(),
  };
}

async function addMedication(reference, data) {
  if (medications.length >= limit) throw new Error(limitMessage);
  const occupied = new Set(medications.map(({ id }) => id));
  const candidates = MEDICATION_IDS.filter((id) => !occupied.has(id));
  await runTransaction(db, async (transaction) => {
    for (const id of candidates) {
      const slot = doc(reference, id);
      if (!(await transaction.get(slot)).exists()) {
        transaction.set(slot, { ...data, createdAt: serverTimestamp() });
        return;
      }
    }
    throw new Error(limitMessage);
  });
}

async function changeMedication(reference, medication, data) {
  const target = doc(reference, medication.id);
  await runTransaction(db, async (transaction) => {
    const current = await transaction.get(target);
    const expected = medication.updatedAt;
    const actual = current.data()?.updatedAt;
    const unchanged = expected === actual || (actual && expected?.isEqual?.(actual));
    if (!current.exists() || !unchanged) {
      throw new Error(changedMessage);
    }
    if (data) {
      transaction.set(target, { ...data, createdAt: current.data().createdAt ?? serverTimestamp() });
    } else {
      transaction.delete(target);
    }
  });
}

async function removeMedication(medication) {
  if (!medicationCollection || busy || !window.confirm(`Delete "${medication.name}"?`)) return;
  const reference = medicationCollection;
  setMessage(pageError, "");
  setBusy(true);
  try {
    await changeMedication(reference, medication);
    if (reference === medicationCollection) status.textContent = "Medication deleted.";
  } catch (error) {
    if (reference === medicationCollection) {
      setMessage(pageError, error.message === changedMessage ? changedMessage : "Could not delete the medication. Please try again.");
    }
  } finally {
    setBusy(false);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!medicationCollection || busy) return;
  const data = readMedication();
  if (!data) return;
  const reference = medicationCollection;
  const original = editing;
  const duplicate = hasDuplicate(data.name, original?.id);
  setBusy(true);
  setMessage(formError, "");
  try {
    if (original) {
      await changeMedication(reference, original, data);
    } else {
      await addMedication(reference, data);
    }
    if (reference !== medicationCollection) return;
    dialog.close();
    const saved = original ? "Medication updated." : "Medication added.";
    status.textContent = duplicate ? `${saved} ${duplicateMessage}` : saved;
  } catch (error) {
    if (reference === medicationCollection) {
      const message = [limitMessage, changedMessage].includes(error.message)
        ? error.message
        : "Could not save the medication. Check your connection and try again.";
      setMessage(formError, message);
      formError.scrollIntoView({ block: "nearest" });
    }
  } finally {
    setBusy(false);
  }
});

addButton.addEventListener("click", () => openEditor());
cancelButton.addEventListener("click", () => dialog.close());
dialog.addEventListener("cancel", (event) => {
  if (busy) event.preventDefault();
});
dialog.addEventListener("close", () => {
  if (document.activeElement === document.body) restoreListFocus(editorTrigger);
});
nameInput.addEventListener("input", () => {
  nameInput.setCustomValidity("");
  updateDuplicateWarning();
});
for (const [field] of dateFields) {
  form.elements.namedItem(field).addEventListener("input", () => byId("medicationEnd").setCustomValidity(""));
}
search.addEventListener("input", () => {
  renderList();
  if (search.value.trim() && !past.classList.contains("hidden")) past.open = true;
});

function loadMedications(user) {
  cancelMedicationLoad?.();
  cancelMedicationLoad = null;
  medicationCollection = null;
  medications = [];
  indicator.hidden = true;
  lists.classList.add("hidden");
  loading.classList.remove("hidden");
  addButton.disabled = true;
  status.textContent = "";
  setMessage(pageError, "");
  retryButton.classList.add("hidden");
  if (dialog.open) dialog.close();

  if (!user || isDemoSession()) {
    window.location.replace("/login.html");
    return;
  }
  const active = getActiveProfile();
  if (!active || active.id.includes("/")) {
    window.location.replace("/profiles.html");
    return;
  }

  const profile = doc(db, "users", user.uid, "profiles", active.id);
  let stopProfile;
  let stopMedications;
  const timeout = window.setTimeout(showLoadError, loadTimeoutMs);
  function cancelLoad() {
    window.clearTimeout(timeout);
    stopProfile?.();
    stopMedications?.();
  }
  cancelMedicationLoad = cancelLoad;

  function showLoadError() {
    if (cancelMedicationLoad !== cancelLoad) return;
    cancelLoad();
    cancelMedicationLoad = null;
    medicationCollection = null;
    loading.classList.add("hidden");
    lists.classList.add("hidden");
    addButton.disabled = true;
    if (dialog.open) dialog.close();
    setMessage(pageError, loadErrorMessage);
    retryButton.classList.remove("hidden");
  }

  stopProfile = onSnapshot(profile, { includeMetadataChanges: true }, (snapshot) => {
    if (snapshot.metadata.fromCache) return;
    if (!snapshot.exists()) {
      cancelLoad();
      cancelMedicationLoad = null;
      medicationCollection = null;
      lists.classList.add("hidden");
      if (dialog.open) dialog.close();
      clearActiveProfile();
      window.location.replace("/profiles.html");
      return;
    }
    setActiveProfile({ id: active.id, name: snapshot.data().name });
    renderActiveProfileIndicator();
    indicator.hidden = false;
    if (stopMedications) return;

    medicationCollection = collection(profile, "medications");
    stopMedications = onSnapshot(medicationCollection, { includeMetadataChanges: true }, (result) => {
      if (result.metadata.fromCache) return;
      window.clearTimeout(timeout);
      medications = result.docs.map((entry) => ({ ...entry.data(), id: entry.id }));
      loading.classList.add("hidden");
      lists.classList.remove("hidden");
      renderList();
      if (dialog.open) updateDuplicateWarning();
    }, showLoadError);
  }, showLoadError);
}

retryButton.addEventListener("click", () => loadMedications(auth.currentUser));
onAuthStateChanged(auth, loadMedications);
