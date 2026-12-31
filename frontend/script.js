/* ---------------- FIREBASE ------------------- */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
    getAuth,
    getRedirectResult,
    GoogleAuthProvider,
    onAuthStateChanged,
    signInWithPopup,
    signInWithRedirect,
    signOut
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
    clearActiveProfile,
    clearDemoSession,
    getActiveProfile,
    getDemoMedications,
    getDemoProfiles,
    isDemoSession,
    renderActiveProfileIndicator,
    saveDemoMedications,
    startDemoSession
} from "./profile-session.js";

const firebaseConfig = {
    apiKey: "AIzaSyCs7rkU1Iq-KZQiPvnbaggwdpE3yBf2syE",
    authDomain: "medsafe-a2649.firebaseapp.com",
    projectId: "medsafe-a2649",
    storageBucket: "medsafe-a2649.firebasestorage.app",
    messagingSenderId: "531601779966",
    appId: "1:531601779966:web:62751319fc3db58dc589af",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

/* ------------ BACKEND API (HF SPACE) ------------ */
const API_URL = "https://indrasr-medsafe.hf.space/predict";
const LABEL_API_URL = "https://indrasr-medsafe.hf.space/interactions/check";

/* ------------ DEMO BUTTONS ------------ */
const watchDemoBtn = document.getElementById("watchDemoBtn");
if (watchDemoBtn) {
    watchDemoBtn.addEventListener("click", (event) => {
        event.preventDefault();
        startDemoSession();
        window.location.href = "/profiles.html";
    });
}

const demoLoginBtn = document.getElementById("demoLoginBtn");
if (demoLoginBtn) {
    demoLoginBtn.addEventListener("click", () => {
        startDemoSession();
        window.location.href = "/profiles.html";
    });
}

/* ------------ LOGIN PAGE ------------ */
const googleBtn = document.getElementById("googleLoginBtn");
const loginStatus = document.getElementById("loginStatus");

if (googleBtn) {
    getRedirectResult(auth)
        .then((result) => {
            if (result && result.user) {
                clearDemoSession();
                clearActiveProfile();
                window.location.href = "/profiles.html";
            }
        })
        .catch((error) => {
            console.error(error);
            if (loginStatus) {
                loginStatus.textContent = `Google Login Failed (${error.code || "error"}). Try opening in Chrome/Safari.`;
            }
        });

    googleBtn.addEventListener("click", async () => {
        clearDemoSession();
        clearActiveProfile();
        if (loginStatus) loginStatus.textContent = "";
        try {
            await signInWithPopup(auth, provider);
            window.location.href = "/profiles.html";
        } catch (error) {
            console.error(error);
            if (
                error?.code === "auth/popup-blocked" ||
                error?.code === "auth/operation-not-supported-in-this-environment"
            ) {
                await signInWithRedirect(auth, provider);
                return;
            }
            const msg = `Google Login Failed (${error?.code || "unknown error"}).`;
            if (loginStatus) loginStatus.textContent = msg;
            alert(msg);
        }
    });
}

/* ------------ LOGOUT BUTTON ------------ */
const logoutBtn = document.getElementById("logoutBtn");

if (logoutBtn) {
    if (isDemoSession()) {
        logoutBtn.textContent = "Exit Demo";
    }
    logoutBtn.addEventListener("click", async () => {
        try {
            clearActiveProfile();
            clearDemoSession();
            if (auth.currentUser) {
                await signOut(auth);
            }
            window.location.href = "/index.html";   // FIXED FOR VERCEL
        } catch (error) {
            console.error(error);
        }
    });
}

/* ------------ MEDICATION PAGE ------------ */
let meds = [];
const medList = document.getElementById("medList");
const demoActive = isDemoSession();
const activeProfile = getActiveProfile();
const resultsBox = document.getElementById("resultsSection");
const resultsList = document.getElementById("resultsList");
const labelCheckBtn = document.getElementById("checkLabelInteractionsBtn");
const labelStatus = document.getElementById("labelCheckStatus");
const labelError = document.getElementById("labelCheckError");
const labelRetry = document.getElementById("labelCheckRetry");
const labelDisclaimer = document.getElementById("labelCheckDisclaimer");
const allergyNotice = document.getElementById("labelAllergyNotice");
let pendingLabelCheck = null;
let profileAllergies = [];
let allergyLookupFailed = false;

const DEMO_PAIR_RULES = {
    "aspirin|ibuprofen": {
        interaction_level: "Moderate Interaction",
        summary: "Taking ibuprofen with aspirin can irritate the stomach lining and may reduce low-dose aspirin's heart-protective effect.",
        source: "Demo reference note (FDA/DailyMed NSAID labeling concepts)"
    },
    "ibuprofen|warfarin": {
        interaction_level: "High Potential Interaction",
        summary: "Major interaction: combining an NSAID like ibuprofen with warfarin can significantly increase bleeding risk.",
        source: "Demo reference note (FDA Warfarin / NSAID labeling concepts)"
    },
    "aspirin|warfarin": {
        interaction_level: "High Potential Interaction",
        summary: "Major interaction: combining aspirin and warfarin increases the risk of serious gastrointestinal or internal bleeding.",
        source: "Demo reference note (FDA Anticoagulant labeling concepts)"
    },
    "ibuprofen|lisinopril": {
        interaction_level: "Moderate Interaction",
        summary: "NSAIDs like ibuprofen may reduce the blood-pressure-lowering effect of lisinopril and add stress on the kidneys.",
        source: "Demo reference note (ACE inhibitor + NSAID labeling concepts)"
    },
    "aspirin|lisinopril": {
        interaction_level: "Low / Monitor",
        summary: "Low-dose aspirin (75-81mg) is commonly co-prescribed with lisinopril, though higher NSAID doses may blunt blood pressure control.",
        source: "Demo reference note"
    },
    "lisinopril|metformin": {
        interaction_level: "Low / No Expected Interaction",
        summary: "Frequently prescribed together for blood pressure and blood sugar management. Monitor routine kidney labs as advised by your doctor.",
        source: "Demo reference note"
    },
    "ibuprofen|metformin": {
        interaction_level: "Low / Monitor",
        summary: "No direct interaction in occasional short-term use, though dehydration or kidney strain from frequent NSAID use should be discussed with a doctor.",
        source: "Demo reference note"
    },
    "aspirin|metformin": {
        interaction_level: "Low / No Expected Interaction",
        summary: "No major interaction at standard low aspirin doses; monitor blood sugar as usual.",
        source: "Demo reference note"
    },
    "clopidogrel|omeprazole": {
        interaction_level: "High Potential Interaction",
        summary: "Omeprazole can reduce activation of clopidogrel (CYP2C19 inhibition), potentially lowering its antiplatelet protection.",
        source: "Demo reference note (FDA Clopidogrel boxed/label warning)"
    },
    "cetirizine|ibuprofen": {
        interaction_level: "Low / No Expected Interaction",
        summary: "No known significant interaction between cetirizine and ibuprofen.",
        source: "Demo reference note"
    },
    "cetirizine|multivitamin": {
        interaction_level: "Low / No Expected Interaction",
        summary: "No known significant interaction.",
        source: "Demo reference note"
    },
    "ibuprofen|multivitamin": {
        interaction_level: "Low / No Expected Interaction",
        summary: "No known significant interaction.",
        source: "Demo reference note"
    },
    "albuterol inhaler|montelukast": {
        interaction_level: "Low / No Expected Interaction",
        summary: "Commonly used together in asthma care plans without a negative drug-drug interaction.",
        source: "Demo reference note"
    },
    "ibuprofen|paracetamol": {
        interaction_level: "Low / Monitor",
        summary: "Different mechanisms; sometimes alternated when advised by a doctor, though total doses and stomach/liver limits must be respected.",
        source: "Demo reference note"
    },
    "metformin|warfarin": {
        interaction_level: "Low / Monitor",
        summary: "No direct major interaction between metformin and warfarin; keep INR and routine blood tests monitored as directed by your doctor.",
        source: "Demo reference note"
    },
    "lisinopril|warfarin": {
        interaction_level: "Low / No Expected Interaction",
        summary: "No direct interaction expected between lisinopril and warfarin; monitor blood pressure and INR per your care plan.",
        source: "Demo reference note"
    }
};

function normalizePairKey(drugA, drugB) {
    return [drugA.trim().toLowerCase(), drugB.trim().toLowerCase()]
        .sort()
        .join("|");
}

function syncDemoMeds() {
    if (demoActive && activeProfile) {
        saveDemoMedications(activeProfile.id, meds);
    }
}

function renderList() {
    if (!medList) return;

    medList.textContent = "";
    resetLabelResults();
    renderAllergyMatches();

    if (meds.length === 0) {
        const empty = document.createElement("p");
        empty.style.color = "#475569";
        empty.style.marginTop = "8px";
        empty.textContent = "No medicines added yet. Add at least two to compare.";
        medList.appendChild(empty);
        return;
    }

    meds.forEach((m, i) => {
        const div = document.createElement("div");
        div.className = "med-item-added";

        const info = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = m.name;
        const br = document.createElement("br");
        const small = document.createElement("small");
        small.textContent = `${m.dosage || ""} ${m.freq || ""}`.trim();
        info.append(strong, br, small);

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-outline";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", () => {
            meds.splice(i, 1);
            syncDemoMeds();
            renderList();
        });

        div.append(info, removeBtn);
        medList.appendChild(div);
    });
}

if (medList && demoActive && activeProfile) {
    const demoMedBanner = document.getElementById("demoMedBanner");
    const demoQuickAdd = document.getElementById("demoQuickAdd");
    if (demoMedBanner) demoMedBanner.classList.remove("hidden");
    if (demoQuickAdd) {
        demoQuickAdd.classList.remove("hidden");
        demoQuickAdd.querySelectorAll("[data-quick-med]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const name = btn.getAttribute("data-quick-med") || "";
                const dosage = btn.getAttribute("data-quick-dosage") || "";
                const freq = btn.getAttribute("data-quick-freq") || "";
                const exists = meds.some(
                    (m) => m.name.toLowerCase() === name.toLowerCase()
                );
                if (!exists && name) {
                    if (meds.length >= 10) {
                        alert("Add up to 10 medications per check.");
                        return;
                    }
                    meds.push({ name, dosage, freq });
                    syncDemoMeds();
                    renderList();
                }
            });
        });
    }
    meds = getDemoMedications(activeProfile.id);
    renderList();
}

const addBtn = document.getElementById("addMedBtn");

if (addBtn) {
    addBtn.addEventListener("click", () => {
        const name = cleanDrugName(document.getElementById("medName").value);
        const dosage = document.getElementById("medDosage").value.trim();
        const freq = document.getElementById("medFreq").value;

        if ([...name].length < 2 || [...name].length > 60) {
            alert("Enter a medication name with 2 to 60 characters.");
            return;
        }

        if (meds.length >= 10) {
            alert("Add up to 10 medications per check.");
            return;
        }

        meds.push({ name, dosage, freq });
        syncDemoMeds();
        renderList();

        document.getElementById("medName").value = "";
        document.getElementById("medDosage").value = "";
        document.getElementById("medFreq").value = "";
    });
}

/* ------------ FDA LABEL CHECKER ------------ */
function cleanDrugName(name) {
    return name.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, "").trim().replace(/\s+/g, " ");
}

function resultText(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    element.className = className;
    return element;
}

function setLabelMessage(element, message) {
    element.textContent = message;
    element.classList.toggle("hidden", !message);
}

function resetLabelResults() {
    if (!labelCheckBtn) return;
    pendingLabelCheck?.abort();
    pendingLabelCheck = null;
    labelCheckBtn.disabled = false;
    resultsList.textContent = "";
    resultsBox.classList.add("hidden");
    labelRetry.classList.add("hidden");
    labelDisclaimer.classList.add("hidden");
    setLabelMessage(labelStatus, "");
    setLabelMessage(labelError, "");
}

function verdictBanner(pair, prefix = "") {
    const banner = resultText("div", prefix + pair.verdictText, "risk-badge label-verdict");
    banner.dataset.verdict = pair.verdict;
    return banner;
}

function renderLabelResults(data) {
    const priority = ["none_found", "cannot_check", "ask_doctor", "do_not_combine"];
    const topPair = data.pairs.reduce((highest, pair) =>
        priority.indexOf(pair.verdict) > priority.indexOf(highest?.verdict) ? pair : highest, null);
    if (topPair) resultsList.append(verdictBanner(topPair, "Overall (most severe pair): "));

    for (const pair of data.pairs) {
        const card = resultText("div", "", "interaction-card");
        card.append(resultText("h3", `${pair.drugA} + ${pair.drugB}`));
        if (pair.verdictText) card.append(verdictBanner(pair));
        if (pair.status === "label_mention") {
            card.append(resultText("p", "Mention in label text"));
            for (const excerpt of pair.excerpts) {
                card.append(
                    resultText("blockquote", `“${excerpt.text}”`),
                    resultText("p", `${pair.source} · ${excerpt.labelDrug}`, "disclaimer")
                );
            }
            if (pair.flagged_contraindicated) {
                card.append(resultText("p", "An excerpt contains “contraindicated”. Read the excerpt in context."));
            }
        } else if (pair.status === "not_found_in_labels") {
            card.append(resultText("p", pair.message), resultText("p", pair.source, "disclaimer"));
        }
        resultsList.append(card);
    }
    for (const drug of data.unknownDrugs) {
        const card = resultText("div", "", "interaction-card");
        card.append(
            resultText("h3", drug.name),
            resultText("p", "No matching FDA drug label was found for this name.")
        );
        resultsList.append(card);
    }
    labelDisclaimer.classList.remove("hidden");
}

async function checkLabelInteractions() {
    if (pendingLabelCheck) return;
    const names = meds.map(({ name }) => cleanDrugName(name));
    const distinct = new Set(names.map((name) => name.toLowerCase().replace(/[-‐‑‒–—]/g, " ").replace(/\s+/g, " ").trim()));
    if (distinct.size < 2) {
        alert("Add at least two different medications.");
        return;
    }
    resetLabelResults();
    const controller = new AbortController();
    pendingLabelCheck = controller;
    labelCheckBtn.disabled = true;
    resultsBox.classList.remove("hidden");
    setLabelMessage(labelStatus, "Checking FDA drug labels...");
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch(LABEL_API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ drugs: names }),
            signal: controller.signal
        });
        const data = await response.json();
        if (pendingLabelCheck !== controller) return;
        if (!response.ok) {
            if (Array.isArray(data.pairs)) renderLabelResults(data);
            const message = typeof data.detail === "string" ? data.detail : "Could not check FDA drug labels. Try again.";
            setLabelMessage(labelError, message);
            labelRetry.classList.remove("hidden");
            return;
        }
        renderLabelResults(data);
    } catch {
        if (pendingLabelCheck !== controller) return;
        const message = controller.signal.aborted
            ? "The FDA label check timed out. Try again."
            : "Could not check FDA drug labels. Check your connection and try again.";
        setLabelMessage(labelError, message);
        labelRetry.classList.remove("hidden");
    } finally {
        window.clearTimeout(timeout);
        if (pendingLabelCheck === controller) {
            pendingLabelCheck = null;
            labelCheckBtn.disabled = false;
            setLabelMessage(labelStatus, "");
        }
    }
}

function renderAllergyMatches() {
    if (!allergyNotice) return;
    const allergies = new Set(profileAllergies.filter((name) => typeof name === "string")
        .map((name) => name.trim().toLowerCase()));
    const matches = new Map();
    for (const { name } of meds) {
        const key = name.trim().toLowerCase();
        if (allergies.has(key)) matches.set(key, name);
    }
    let message = matches.size ? `Allergy match: ${[...matches.values()].join(", ")}` : "";
    if (allergyLookupFailed) message = "Could not load this profile's allergy list.";
    setLabelMessage(allergyNotice, message);
}

if (labelCheckBtn) {
    labelCheckBtn.addEventListener("click", checkLabelInteractions);
    labelRetry.addEventListener("click", checkLabelInteractions);

    if (demoActive) {
        profileAllergies = getDemoProfiles().find(({ id }) => id === activeProfile?.id)?.allergies ?? [];
        renderAllergyMatches();
    } else if (activeProfile) {
        onAuthStateChanged(auth, async (user) => {
            profileAllergies = [];
            allergyLookupFailed = false;
            renderAllergyMatches();
            if (!user) return;
            try {
                const { doc, getDoc, getFirestore } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
                const profile = await getDoc(doc(getFirestore(app), "users", user.uid, "profiles", activeProfile.id));
                if (auth.currentUser?.uid !== user.uid || getActiveProfile()?.id !== activeProfile.id) return;
                const allergies = profile.data()?.allergies;
                profileAllergies = Array.isArray(allergies) ? allergies : [];
                renderAllergyMatches();
            } catch {
                if (auth.currentUser?.uid === user.uid && getActiveProfile()?.id === activeProfile.id) {
                    allergyLookupFailed = true;
                    renderAllergyMatches();
                }
            }
        });
    }
}

/* ------------ LEGACY API CALL / DEMO COMPARISON ------------ */
const checkBtn = document.getElementById("checkInteractionsBtn");

function showDemoResult(drug1, drug2, entry) {
    const card = document.createElement("div");
    card.className = "interaction-card";

    const levelLower = entry.interaction_level.toLowerCase();
    let badgeClass = "risk-moderate";
    if (levelLower.includes("high")) {
        card.classList.add("high");
        badgeClass = "risk-high";
    } else if (levelLower.includes("low")) {
        card.classList.add("low");
        badgeClass = "risk-low";
    }

    const badge = document.createElement("div");
    badge.className = `risk-badge ${badgeClass}`;
    badge.textContent = entry.interaction_level;

    const title = document.createElement("h3");
    title.textContent = `${drug1} + ${drug2}`;

    const summary = document.createElement("p");
    summary.textContent = entry.summary;

    const source = document.createElement("p");
    source.className = "disclaimer";
    source.textContent = `${entry.source} — Demo preview only, not medical advice.`;

    card.append(badge, title, summary, source);
    resultsList.appendChild(card);
}

if (checkBtn) {
    checkBtn.addEventListener("click", async () => {

        resultsList.textContent = "";
        resultsBox.classList.remove("hidden");

        if (meds.length < 2) {
            alert("Add at least two medications.");
            return;
        }

        const pairs = [];
        for (let i = 0; i < meds.length; i++) {
            for (let j = i + 1; j < meds.length; j++) {
                pairs.push([meds[i].name, meds[j].name]);
            }
        }

        checkBtn.disabled = true;
        const originalText = checkBtn.textContent;
        checkBtn.textContent = "Comparing...";

        try {
            for (const [d1, d2] of pairs) {
                if (demoActive) {
                    const key = normalizePairKey(d1, d2);
                    const demoMatch = DEMO_PAIR_RULES[key];
                    if (demoMatch) {
                        showDemoResult(d1, d2, demoMatch);
                        continue;
                    }
                }

                try {
                    const controller = new AbortController();
                    const timerId = window.setTimeout(() => controller.abort(), 7000);
                    const response = await fetch(API_URL, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            drug1: d1,
                            drug2: d2
                        }),
                        signal: controller.signal
                    });
                    window.clearTimeout(timerId);

                    const data = await response.json();

                    if (data.success) {
                        showResult(data.data);
                    } else if (demoActive) {
                        showDemoResult(d1, d2, {
                            interaction_level: "Demo Comparison Unavailable",
                            summary: `No built-in demo rule for ${d1} + ${d2}, and the backend returned an error. Ask your doctor or pharmacist.`,
                            source: "Demo fallback"
                        });
                    } else {
                        showError(data.error || "Unknown API error.");
                    }

                } catch (error) {
                    if (demoActive) {
                        showDemoResult(d1, d2, {
                            interaction_level: "Demo Comparison (Custom Pair)",
                            summary: `No built-in demo rule for ${d1} + ${d2}, and the live backend is currently unreachable or waking up. Always verify custom pairs with a doctor or pharmacist.`,
                            source: "Demo fallback"
                        });
                    } else {
                        console.error(error);
                        showError("API request failed.");
                    }
                }
            }
        } finally {
            checkBtn.disabled = false;
            checkBtn.textContent = originalText;
        }
    });
}

function showResult(d) {
    const card = document.createElement("div");
    card.className = "interaction-card";

    card.append(
        resultText("h3", `${d.drug1} + ${d.drug2}`),
        resultText("p", `Risk: ${d.interaction_level}`),
        resultText("p", `Similarity: ${d.similarity.toFixed(3)}`),
        resultText("p", `BioBERT: ${d.bio_bert_message}`),
        resultText("p", `FLAN Explanation: ${d.flan_explanation}`)
    );

    resultsList.appendChild(card);
}

function showError(message) {
    const card = document.createElement("div");
    card.className = "interaction-card";
    card.style.border = "2px solid red";

    card.append(resultText("p", `Error: ${message}`));

    resultsList.appendChild(card);
}

/* ------------ CLEAR ------------ */
const clearBtn = document.getElementById("clearAllBtn");

if (clearBtn) {
    clearBtn.addEventListener("click", () => {
        meds = [];
        syncDemoMeds();
        renderList();
        resultsList.textContent = "";
        resultsBox.classList.add("hidden");
    });
}

/* ------------ ACTIVE PROFILE INDICATOR ------------ */
const requiresProfile = document.body?.dataset.requiresProfile === "true";
renderActiveProfileIndicator({ requireProfile: requiresProfile });

export { app, auth };
