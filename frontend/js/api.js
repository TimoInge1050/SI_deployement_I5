const API_URL = "/api";
const OPERATOR_STORAGE_KEY = "suivi-process-operator-id";

async function request(path, options) {
  const headers = new Headers(options?.headers);
  const operatorId = localStorage.getItem("suivi-process-operator-id");
  if (operatorId) {
    headers.set("X-Operator-Id", operatorId);
  }
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (response.status === 204) {
    return null;
  }

  let result;
  try {
    result = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`La requête a échoué (${response.status})`);
    }
    throw new Error("Le serveur a renvoyé une réponse JSON invalide");
  }
  if (!response.ok) {
    throw new Error(result.error || `La requête a échoué (${response.status})`);
  }
  return result;
}

export function getOperators() {
  return request("/operateurs");
}

export async function initializeOperatorContext() {
  const selector = document.querySelector("#current-operator");
  const role = document.querySelector("#current-operator-role");
  const adminLink = document.querySelector("#operator-admin-link");
  const operators = await getOperators();
  if (operators.length === 0) {
    throw new Error("Aucun opérateur n’est configuré dans la base de données.");
  }

  const storedId = localStorage.getItem(OPERATOR_STORAGE_KEY);
  let current = operators.find((operator) => String(operator.id_operateur) === storedId);
  if (!current) {
    [current] = operators;
    localStorage.setItem(OPERATOR_STORAGE_KEY, String(current.id_operateur));
  }

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
  selector.innerHTML = operators.map((operator) => {
    const name = `${operator.prenom} ${operator.nom}`;
    return `<option value="${escapeHtml(operator.id_operateur)}">${escapeHtml(name)}${operator.admin ? " — Admin" : ""}</option>`;
  }).join("");
  selector.value = String(current.id_operateur);
  role.textContent = current.admin ? "Administrateur" : "Opérateur";
  if (adminLink) {
    adminLink.hidden = !current.admin;
  }
  if (!selector.dataset.operatorContextInitialized) {
    selector.addEventListener("change", () => {
      localStorage.setItem(OPERATOR_STORAGE_KEY, selector.value);
      window.location.reload();
    });
    selector.dataset.operatorContextInitialized = "true";
  }
  return current;
}

export function createOperator(operator) {
  return request("/operateurs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(operator),
  });
}

export function deleteOperator(operatorId) {
  return request(`/operateurs/${encodeURIComponent(operatorId)}`, { method: "DELETE" });
}

export function getAutomates() {
  return request("/automates");
}

export function getAutomateOperators(automateId) {
  return request(`/automates/${encodeURIComponent(automateId)}/operators`);
}

export function updateAutomateOperators(automateId, operatorIds) {
  return request(`/automates/${encodeURIComponent(automateId)}/operators`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operatorIds }),
  });
}

export function getAutomateStatus(automateId) {
  return request(`/automates/${encodeURIComponent(automateId)}/status`);
}

export function createAutomate(automate) {
  return request("/automates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(automate),
  });
}

export function deleteAutomate(automateId) {
  return request(`/automates/${encodeURIComponent(automateId)}`, {
    method: "DELETE",
  });
}

export function getVariables(automateId) {
  return request(`/automates/${encodeURIComponent(automateId)}/variables`);
}

export function getReadings(variableId, from, to) {
  const parameters = new URLSearchParams({ limit: "1000" });
  if (from) {
    parameters.set("from", from);
  }
  if (to) {
    parameters.set("to", to);
  }
  return request(`/variables/${encodeURIComponent(variableId)}/releves?${parameters}`);
}

export function createVariable(automateId, variable) {
  return request(`/automates/${encodeURIComponent(automateId)}/variables`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(variable),
  });
}

export function updateVariable(variableId, variable) {
  return request(`/variables/${encodeURIComponent(variableId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(variable),
  });
}

export function deleteVariable(variableId) {
  return request(`/variables/${encodeURIComponent(variableId)}`, {
    method: "DELETE",
  });
}

export async function getBackendStatus() {
  const response = await fetch(`/health`, { method: "GET" });
  if (response.status === 204) {
    return null;
  }
  return response.json();
}