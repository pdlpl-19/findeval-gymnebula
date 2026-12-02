-- Esquema inicial de GymNebula.
-- Ejecutar una sola vez en una instalación nueva.

CREATE DATABASE IF NOT EXISTS gymnebula
  CHARACTER SET utf8mb4;

USE gymnebula;

CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(150) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  nombre VARCHAR(80) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'cliente',
  totp_secret_enc BLOB NULL,
  totp_enabled TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  aforo INT NOT NULL,
  plazas_libres INT NOT NULL,
  horario VARCHAR(40) NOT NULL,
  CONSTRAINT chk_clases_aforo CHECK (aforo > 0),
  CONSTRAINT chk_clases_plazas
    CHECK (plazas_libres >= 0 AND plazas_libres <= aforo)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reservas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  clase_id INT NOT NULL,
  creada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_reserva_usuario_clase
    UNIQUE (usuario_id, clase_id),
  CONSTRAINT fk_reservas_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_reservas_clase
    FOREIGN KEY (clase_id) REFERENCES clases(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

INSERT INTO clases (nombre, aforo, plazas_libres, horario) VALUES
  ('Spinning', 18, 6, 'Lu/Mi 18:00-19:00'),
  ('Yoga', 22, 14, 'Ma/Ju 10:00-11:00'),
  ('Crossfit', 16, 2, 'Lu-Vi 07:00-08:00'),
  ('Pilates', 20, 9, 'Sa 11:00-12:00');
