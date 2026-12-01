let pool;

function getPool() {
  pool ??= require("../db");
  return pool;
}

function isAdmin(operator) {
  return Number(operator?.admin) === 1 || operator?.admin === true;
}

function operatorCanAccessAutomate(operator, automate) {
  return isAdmin(operator)
    || Number(automate?.id_operateur_createur) === Number(operator?.id_operateur)
    || Number(automate?.shared) === 1;
}

async function canAccessAutomate(automateId, operator) {
  if (isAdmin(operator)) {
    return true;
  }

  const automates = await getPool().query(
    `SELECT a.id_operateur_createur,
            EXISTS (
              SELECT 1
              FROM automate_operateur AS ao
              WHERE ao.id_automate = a.id_automate
                AND ao.id_operateur = ?
            ) AS shared
     FROM automate AS a
     WHERE a.id_automate = ?
    `,
    [operator.id_operateur, automateId],
  );
  return automates.length > 0 && operatorCanAccessAutomate(operator, automates[0]);
}

async function operatorContext(req, res, next) {
  if (req.method === "GET" && req.path === "/operateurs") {
    return next();
  }

  const rawId = req.get("x-operator-id");
  if (!rawId || !/^\d+$/.test(rawId)) {
    return res.status(400).json({ error: "Sélectionnez un opérateur pour continuer" });
  }
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: "Identifiant d’opérateur invalide" });
  }

  try {
    const operators = await getPool().query(
      "SELECT id_operateur, nom, prenom, admin FROM operateur WHERE id_operateur = ?",
      [id],
    );
    if (operators.length === 0) {
      return res.status(404).json({ error: "Opérateur introuvable" });
    }
    req.operator = operators[0];
    return next();
  } catch (error) {
    console.error("Échec du chargement de l’opérateur courant :", error);
    return res.status(500).json({ error: "Impossible de charger l’opérateur courant" });
  }
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req.operator)) {
    return res.status(403).json({ error: "Cette action est réservée à un administrateur" });
  }
  return next();
}

module.exports = {
  canAccessAutomate,
  isAdmin,
  operatorCanAccessAutomate,
  operatorContext,
  requireAdmin,
};
