//Les fonctions annexe (de type validation et serialisation) ont été programmés par IA, les fonctions principales (get, post, patch) ont été programmées par l'humain sous assistance.

const { isIP } = require("node:net");
const express = require("express");
const pool = require("../db");
const { requireAdmin } = require("../services/operator-access");
const {
  getAutomateConnectionStatus,
  getAutomateStatus,
} = require("../services/automate-monitor");
const { canAccessAutomate, isAdmin } = require("../services/operator-access");

const router = express.Router();
const columns = {
  nom: "nom",
  adresse_ip: "adresse_ip",
  port: "port",
  protocole: "protocole",
  unit_id: "unit_id",
  actif: "actif",
};
const selectFields = `
  a.id_automate, a.id_operateur_createur, a.nom, a.adresse_ip,
  a.port, a.protocole, a.unit_id, a.actif
`;
// Convertit un identifiant d’URL en entier positif, sinon retourne null.
function parseId(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
// Valide les champs fournis avant la création ou la modification d’un automate.
function validateBody(body, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Le corps de la requête doit être un objet JSON" };
  }

  const unknownFields = Object.keys(body).filter((key) => !Object.hasOwn(columns, key));
  if (unknownFields.length > 0) {
    return { error: `Champ(s) inconnu(s) : ${unknownFields.join(", ")}` };
  }

  if (partial && Object.keys(body).length === 0) {
    return { error: "Au moins un champ doit être fourni" };
  }

  const values = {};
  const has = (field) => Object.hasOwn(body, field);

  if (!partial || has("nom")) {
    if (typeof body.nom !== "string" || body.nom.trim().length === 0 || body.nom.trim().length > 100) {
      return { error: "nom doit contenir entre 1 et 100 caractères" };
    }
    values.nom = body.nom.trim();
  }

  if (!partial || has("adresse_ip")) {
    if (typeof body.adresse_ip !== "string" || isIP(body.adresse_ip) === 0) {
      return { error: "adresse_ip doit être une adresse IPv4 ou IPv6 valide" };
    }
    values.adresse_ip = body.adresse_ip;
  }

  if (has("port")) {
    if (!Number.isInteger(body.port) || body.port < 1 || body.port > 65535) {
      return { error: "port doit être un entier entre 1 et 65535" };
    }
    values.port = body.port;
  }

  if (has("protocole")) {
    if (body.protocole !== "Modbus TCP") {
      return { error: "Seul le protocole Modbus TCP est pris en charge" };
    }
    values.protocole = body.protocole;
  }

  if (has("unit_id")) {
    if (!Number.isInteger(body.unit_id) || body.unit_id < 0 || body.unit_id > 255) {
      return { error: "unit_id doit être un entier entre 0 et 255" };
    }
    values.unit_id = body.unit_id;
  }

  if (has("actif")) {
    if (typeof body.actif !== "boolean") {
      return { error: "actif doit être un booléen" };
    }
    values.actif = body.actif;
  }

  return { values };
}

// GET /api/automates : renvoie la liste des automates.
router.get("/", async (req, res) => {
  try {
    const automates = await pool.query(`
      SELECT ${selectFields}
      FROM automate AS a
      WHERE (? = TRUE OR a.id_operateur_createur = ?
        OR EXISTS (
          SELECT 1 FROM automate_operateur AS ao
          WHERE ao.id_automate = a.id_automate
            AND ao.id_operateur = ?
        ))
      ORDER BY a.id_automate
    `, [isAdmin(req.operator), req.operator.id_operateur, req.operator.id_operateur]);
    res.json(automates.map((automate) => ({
      ...automate,
      ...getAutomateConnectionStatus(automate.id_automate, Number(automate.actif) === 1),
    })));
  } catch (error) {
    console.error("Échec de la récupération des automates :", error);
    res.status(500).json({ error: "Impossible de récupérer les automates" });
  }
});

// GET /api/automates/:id : renvoie un automate ou une erreur 404.
router.get("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identifiant d’automate invalide" });
  }

  try {
    if (!(await canAccessAutomate(id, req.operator))) {
      return res.status(404).json({ error: "Automate introuvable" });
    }
    const automates = await pool.query(
      `SELECT ${selectFields} FROM automate AS a WHERE a.id_automate = ?`,
      [id],
    );
    if (automates.length === 0) {
      return res.status(404).json({ error: "Automate introuvable" });
    }
    res.json({
      ...automates[0],
      ...getAutomateConnectionStatus(automates[0].id_automate, Number(automates[0].actif) === 1),
    });
  } catch (error) {
    console.error("Échec de la récupération de l’automate :", error);
    res.status(500).json({ error: "Impossible de récupérer l’automate" });
  }
});

// GET /api/automates/:id/operators : liste les opérateurs autorisés sur un automate.
router.get("/:id/operators", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identifiant d’automate invalide" });
  }
  try {
    const automates = await pool.query(
      "SELECT id_operateur_createur FROM automate WHERE id_automate = ?",
      [id],
    );
    if (automates.length === 0) {
      return res.status(404).json({ error: "Automate introuvable" });
    }
    const shares = await pool.query(
      "SELECT id_operateur FROM automate_operateur WHERE id_automate = ? ORDER BY id_operateur",
      [id],
    );
    const operatorIds = new Set(shares.map((share) => Number(share.id_operateur)));
    if (automates[0].id_operateur_createur !== null) {
      operatorIds.add(Number(automates[0].id_operateur_createur));
    }
    res.json({ operatorIds: [...operatorIds] });
  } catch (error) {
    console.error("Échec du chargement des opérateurs associés à l’automate :", error);
    res.status(500).json({ error: "Impossible de charger les accès de l’automate" });
  }
});

// PUT /api/automates/:id/operators : remplace les accès partagés à un automate.
router.put("/:id/operators", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identifiant d’automate invalide" });
  }
  const { operatorIds } = req.body ?? {};
  if (!Array.isArray(operatorIds) || operatorIds.some(
    (operatorId) => !Number.isSafeInteger(operatorId) || operatorId < 1,
  )) {
    return res.status(400).json({ error: "operatorIds doit être une liste d’identifiants positifs" });
  }

  try {
    const automates = await pool.query(
      "SELECT id_operateur_createur FROM automate WHERE id_automate = ?",
      [id],
    );
    if (automates.length === 0) {
      return res.status(404).json({ error: "Automate introuvable" });
    }

    const uniqueIds = [...new Set(operatorIds)];
    const ownerId = automates[0].id_operateur_createur === null
      ? null
      : Number(automates[0].id_operateur_createur);
    if (ownerId !== null && !uniqueIds.includes(ownerId)) {
      uniqueIds.push(ownerId);
    }
    if (uniqueIds.length > 0) {
      const placeholders = uniqueIds.map(() => "?").join(", ");
      const existingOperators = await pool.query(
        `SELECT id_operateur FROM operateur WHERE id_operateur IN (${placeholders})`,
        uniqueIds,
      );
      if (existingOperators.length !== uniqueIds.length) {
        return res.status(400).json({ error: "Un ou plusieurs opérateurs sont introuvables" });
      }
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query("DELETE FROM automate_operateur WHERE id_automate = ?", [id]);
      for (const operatorId of uniqueIds) {
        if (operatorId !== ownerId) {
          await connection.query(
            "INSERT INTO automate_operateur (id_automate, id_operateur) VALUES (?, ?)",
            [id, operatorId],
          );
        }
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    res.json({ id_automate: id, operatorIds: uniqueIds });
  } catch (error) {
    console.error("Échec de la mise à jour des accès de l’automate :", error);
    res.status(500).json({ error: "Impossible de modifier les accès de l’automate" });
  }
});

// GET /api/automates/:id/status : renvoie l’état de connexion et les journaux récents.
router.get("/:id/status", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identifiant d’automate invalide" });
  }

  try {
    if (!(await canAccessAutomate(id, req.operator))) {
      return res.status(404).json({ error: "Automate introuvable" });
    }
    const automates = await pool.query(
      `SELECT id_automate, actif FROM automate WHERE id_automate = ?`,
      [id],
    );
    if (automates.length === 0) {
      return res.status(404).json({ error: "Automate introuvable" });
    }
    res.json({
      id_automate: automates[0].id_automate,
      ...getAutomateStatus(id, Number(automates[0].actif) === 1),
    });
  } catch (error) {
    console.error("Échec de la récupération de l’état de l’automate :", error);
    res.status(500).json({ error: "Impossible de récupérer l’état de l’automate" });
  }
});

// POST /api/automates : valide et enregistre un nouvel automate.
router.post("/", async (req, res) => {
  const { values, error } = validateBody(req.body);
  if (error) {
    return res.status(400).json({ error });
  }

  try {
    const result = await pool.query(
      `INSERT INTO automate
         (id_operateur_createur, nom, adresse_ip, port, protocole, unit_id, actif)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        req.operator.id_operateur,
        values.nom,
        values.adresse_ip,
        values.port ?? 502,
        values.protocole ?? "Modbus TCP",
        values.unit_id ?? 1,
        values.actif ?? true,
      ],
    );
    const automates = await pool.query(
      `SELECT ${selectFields} FROM automate AS a WHERE a.id_automate = ?`,
      [result.insertId],
    );
    res.status(201).json(automates[0]);
  } catch (error) {
    console.error("Échec de la création de l’automate :", error);
    res.status(500).json({ error: "Impossible de créer l’automate" });
  }
});

// PATCH /api/automates/:id : modifie les champs fournis, y compris actif.
router.patch("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identifiant d’automate invalide" });
  }

  const { values, error } = validateBody(req.body, true);
  if (error) {
    return res.status(400).json({ error });
  }

  try {
    if (!(await canAccessAutomate(id, req.operator))) {
      return res.status(404).json({ error: "Automate introuvable" });
    }
    const existing = await pool.query(
      "SELECT id_automate FROM automate WHERE id_automate = ?",
      [id],
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: "Automate introuvable" });
    }

    const fields = Object.keys(values);
    await pool.query(
      `UPDATE automate SET ${fields.map((field) => `${columns[field]} = ?`).join(", ")}
       WHERE id_automate = ?`,
      [...fields.map((field) => values[field]), id],
    );
    const automates = await pool.query(
      `SELECT ${selectFields} FROM automate AS a WHERE a.id_automate = ?`,
      [id],
    );
    res.json(automates[0]);
  } catch (error) {
    console.error("Échec de la modification de l’automate :", error);
    res.status(500).json({ error: "Impossible de modifier l’automate" });
  }
});

// DELETE /api/automates/:id : supprime un automate et ses données liées.
router.delete("/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Identifiant d’automate invalide" });
  }

  try {
    const result = await pool.query(
      "DELETE FROM automate WHERE id_automate = ?",
      [id],
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Automate introuvable" });
    }
    res.status(204).end();
  } catch (error) {
    console.error("Échec de la suppression de l’automate :", error);
    res.status(500).json({ error: "Impossible de supprimer l’automate" });
  }
});

module.exports = router;
