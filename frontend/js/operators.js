import {
  createOperator,
  deleteOperator,
  getAutomateOperators,
  getAutomates,
  getOperators,
  updateAutomateOperators,
  initializeOperatorContext,
} from "./api.js";

const pageMessage = document.querySelector("#admin-message");
const adminContent = document.querySelector("#admin-content");
const deniedMessage = document.querySelector("#admin-denied");
const operatorForm = document.querySelector("#operator-form");
const operatorsList = document.querySelector("#operators-list");
const automateShares = document.querySelector("#automate-shares");
let currentOperator;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function showMessage(text, kind = "success") {
  pageMessage.textContent = text;
  pageMessage.className = `alert alert-${kind}`;
  pageMessage.hidden = false;
}

async function loadOperators() {
  const operators = await getOperators();
  operatorsList.innerHTML = operators.map((operator) => `
    <tr>
      <td class="fw-semibold">${escapeHtml(operator.prenom)} ${escapeHtml(operator.nom)}</td>
      <td><span class="badge ${operator.admin ? "text-bg-primary" : "text-bg-light border text-secondary"}">${operator.admin ? "Admin" : "Opérateur"}</span></td>
      <td class="text-end">
        <button class="btn btn-sm btn-outline-danger" type="button" data-delete-operator="${escapeHtml(operator.id_operateur)}" ${Number(operator.id_operateur) === Number(currentOperator.id_operateur) ? "disabled" : ""}>Supprimer</button>
      </td>
    </tr>
  `).join("");
  return operators;
}

async function loadAutomateShares(operators) {
  const automates = await getAutomates();
  const shares = await Promise.all(automates.map(async (automate) => ({
    automate,
    operatorIds: (await getAutomateOperators(automate.id_automate)).operatorIds,
  })));
  if (shares.length === 0) {
    automateShares.innerHTML = '<p class="text-secondary mb-0">Aucune API n’est enregistrée.</p>';
    return;
  }

  automateShares.innerHTML = shares.map(({ automate, operatorIds }) => `
    <form class="automate-share-form border rounded-3 p-3 mb-3" data-automate-id="${escapeHtml(automate.id_automate)}">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <h3 class="h6 fw-bold mb-1">${escapeHtml(automate.nom)}</h3>
          <p class="small text-secondary mb-0">${escapeHtml(automate.adresse_ip)}:${escapeHtml(automate.port)}${automate.id_operateur_createur ? ` · Créateur : ${escapeHtml(operators.find((operator) => Number(operator.id_operateur) === Number(automate.id_operateur_createur))?.prenom ?? "Opérateur")} ${escapeHtml(operators.find((operator) => Number(operator.id_operateur) === Number(automate.id_operateur_createur))?.nom ?? "")}` : " · Aucun créateur (ancienne API)"}</p>
        </div>
        <button class="btn btn-sm btn-outline-primary" type="submit">Enregistrer le partage</button>
      </div>
      <div class="d-flex flex-wrap gap-3">
        ${operators.map((operator) => {
          const creator = Number(operator.id_operateur) === Number(automate.id_operateur_createur);
          const checked = creator || operatorIds.includes(Number(operator.id_operateur));
          return `<div class="form-check">
            <input class="form-check-input" id="share-${escapeHtml(automate.id_automate)}-${escapeHtml(operator.id_operateur)}" type="checkbox" value="${escapeHtml(operator.id_operateur)}" ${checked ? "checked" : ""} ${creator ? "disabled" : ""}>
            <label class="form-check-label" for="share-${escapeHtml(automate.id_automate)}-${escapeHtml(operator.id_operateur)}">${escapeHtml(operator.prenom)} ${escapeHtml(operator.nom)}${creator ? " (créateur)" : ""}</label>
          </div>`;
        }).join("")}
      </div>
    </form>
  `).join("");
}

async function refreshPage() {
  try {
    const operators = await loadOperators();
    await loadAutomateShares(operators);
  } catch (error) {
    showMessage(error.message, "danger");
  }
}

initializeOperatorContext()
  .then(async (operator) => {
    currentOperator = operator;
    if (!operator.admin) {
      deniedMessage.hidden = false;
      return;
    }
    adminContent.hidden = false;
    await refreshPage();
  })
  .catch((error) => showMessage(error.message, "danger"));

operatorForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = operatorForm.elements;
  try {
    await createOperator({
      prenom: form.prenom.value.trim(),
      nom: form.nom.value.trim(),
      admin: form.admin.checked,
    });
    operatorForm.reset();
    currentOperator = await initializeOperatorContext();
    showMessage("L’opérateur a été ajouté.");
    await refreshPage();
  } catch (error) {
    showMessage(error.message, "danger");
  }
});

operatorsList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-delete-operator]");
  if (!button || !window.confirm("Supprimer cet opérateur ? Ses partages seront retirés.")) {
    return;
  }
  try {
    await deleteOperator(button.dataset.deleteOperator);
    showMessage("L’opérateur a été supprimé.");
    await refreshPage();
  } catch (error) {
    showMessage(error.message, "danger");
  }
});

automateShares.addEventListener("submit", async (event) => {
  const form = event.target.closest(".automate-share-form");
  if (!form) {
    return;
  }
  event.preventDefault();
  const operatorIds = [...form.querySelectorAll('input[type="checkbox"]:checked')]
    .map((checkbox) => Number(checkbox.value));
  try {
    await updateAutomateOperators(form.dataset.automateId, operatorIds);
    showMessage("Les accès à l’API ont été mis à jour.");
  } catch (error) {
    showMessage(error.message, "danger");
  }
});
