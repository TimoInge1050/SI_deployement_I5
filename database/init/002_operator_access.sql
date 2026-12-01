USE suivi_process;

CREATE TABLE operateur (
    id_operateur INT PRIMARY KEY AUTO_INCREMENT,
    nom VARCHAR(100) NOT NULL,
    prenom VARCHAR(100) NOT NULL,
    admin BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO operateur (nom, prenom, admin)
VALUES ('Administrateur', 'TP', TRUE);

ALTER TABLE automate
    ADD COLUMN id_operateur_createur INT NULL,
    ADD CONSTRAINT fk_automate_operateur_createur
        FOREIGN KEY (id_operateur_createur)
        REFERENCES operateur(id_operateur)
        ON DELETE SET NULL;

CREATE TABLE automate_operateur (
    id_automate INT NOT NULL,
    id_operateur INT NOT NULL,
    PRIMARY KEY (id_automate, id_operateur),
    FOREIGN KEY (id_automate)
        REFERENCES automate(id_automate)
        ON DELETE CASCADE,
    FOREIGN KEY (id_operateur)
        REFERENCES operateur(id_operateur)
        ON DELETE CASCADE
);

CREATE INDEX idx_automate_operateur_operateur
    ON automate_operateur (id_operateur, id_automate);

CREATE TABLE alarme (
    id_alarme INT PRIMARY KEY AUTO_INCREMENT,
    id_variable INT NOT NULL,
    id_operateur INT NOT NULL,
    seuil_haut DOUBLE,
    seuil_bas DOUBLE,
    actif BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (id_variable)
        REFERENCES variable(id_variable)
        ON DELETE CASCADE,
    FOREIGN KEY (id_operateur)
        REFERENCES operateur(id_operateur)
        ON DELETE CASCADE
);
