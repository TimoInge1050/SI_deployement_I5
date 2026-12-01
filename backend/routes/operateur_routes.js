const express = require("express");
const pool = require("../db");
const { requireAdmin } = require("../services/operator-access");

const router = express.Router();

// Convertit un identifiant d’URL en entier positif, sinon retourne null.
function parseId(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// Vérifie et normalise les informations envoyées pour créer un opérateur.
function validateOperator(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Le corps de la requête doit être un objet JSON" };
  }
  const allowedFields = new Set(["nom", "prenom", "admin"]);
  const unknownFields = Object.keys(body).filter((key) => !allowedFields.has(key));
  if (unknownFields.length > 0) {
    return { error: `Champ(s) inconnu(s) : ${unknownFields.join(", ")}` };
  }
  if (typeof body.nom !== "string" || body.nom.trim().length === 0 || body.nom.trim().length > 100) {
    return { error: "nom doit contenir entre 1 et 100 caractères" };
  }
  if (typeof body.prenom !== "string" || body.prenom.trim().length === 0 || body.prenom.trim().length > 100) {
    return { error: "prenom doit contenir entre 1 et 100 caractères" };
  }
  if (body.admin !== undefined && typeof body.admin !== "boolean") {
    return { error: "admin doit être un booléen" };
  }
  return { values: { nom: body.nom.trim(), prenom: body.prenom.trim(), admin: body.admin ?? false } };
}

// GET /api/operateurs : renvoie la liste des opérateurs.
router.get("/", async (_req, res) => {
  try {
    const operators = await pool.query(
      `SELECT id_operateur, nom, prenom, admin
       FROM operateur
       ORDER BY nom, prenom, id_operateur`,
    );
    res.json(operators);
  } catch (error) {
    console.error("Échec de la récupération des opérateurs :", error);
    res.status(500).json({ error: "Impossible de récupérer les opérateurs" });
  }
});

// POST /api/operateurs : crée un opérateur après vérification des données.
router.post("/", requireAdmin, async (req, res) => {
  const { values, error } = validateOperator(req.body);
  if (error) {
    return res.status(400).json({ error });
  }

  try {
    const result = await pool.query(
      "INSERT INTO operateur (nom, prenom, admin) VALUES (?, ?, ?)",
      [values.nom, values.prenom, values.admin],
    );
    const operators = await pool.query(
      `SELECT id_operateur, nom, prenom, admin
       FROM operateur WHERE id_operateur = ?`,
      [result.insertId],
    );
    res.status(201).json(operators[0]);
  } catch (error) {
    console.error("Échec de la création de l’opérateur :", error);
    res.status(500).json({ error: "Impossible de créer l’opérateur" });
  }
});

// DELETE /api/operateurs/:id : supprime un opérateur si les règles le permettent.
router.delete("/:id", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identifiant d’opérateur invalide" });
  }
  if (id === Number(req.operator.id_operateur)) {
    return res.status(409).json({ error: "Sélectionnez un autre opérateur avant de supprimer celui-ci" });
  }

  try {
    const operators = await pool.query(
      "SELECT admin FROM operateur WHERE id_operateur = ?",
      [id],
    );
    if (operators.length === 0) {
      return res.status(404).json({ error: "Opérateur introuvable" });
    }
    if (Number(operators[0].admin) === 1) {
      const admins = await pool.query("SELECT COUNT(*) AS count FROM operateur WHERE admin = TRUE");
      if (Number(admins[0].count) <= 1) {
        return res.status(409).json({ error: "Le dernier administrateur ne peut pas être supprimé" });
      }
    }

    await pool.query("DELETE FROM operateur WHERE id_operateur = ?", [id]);
    res.status(204).end();
  } catch (error) {
    console.error("Échec de la suppression de l’opérateur :", error);
    res.status(500).json({ error: "Impossible de supprimer l’opérateur" });
  }
});

module.exports = router;
