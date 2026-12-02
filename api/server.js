// GymNebula — API de reservas del gimnasio
// Este código contiene vulnerabilidades DELIBERADAS con fines didácticos (práctica de fin de evaluación).
// No desplegar nunca fuera del laboratorio.
const express = require('express');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const {
  descifrarSecreto,
  verificarCodigo
} = require('./mfa');
const CONFIG = require('./config');
const app = express();
app.set('trust proxy', 1);
const limiteAutenticacion = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.'
  }
});
// Captura errores de funciones async y los envía al middleware central.
const asyncHandler = fn => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
const db = mysql.createPool(CONFIG.DB);

// Reduce la información que revela Express.
app.disable('x-powered-by');

app.use(express.json({ limit: '10kb' }));

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;

  if (!token) {
    return res.status(401).json({
      error: 'Falta el token de sesión'
    });
  }

  try {
    const payload = jwt.verify(token, CONFIG.JWT_SECRET, {
      algorithms: ['HS256']
    });

    if (!payload || !Number.isInteger(Number(payload.sub))) {
      return res.status(401).json({
        error: 'Token de sesión no válido'
      });
    }

    if (payload.purpose !== 'session') {
      return res.status(401).json({
        error: 'Token no válido para esta operación'
      });
    }

    req.user = payload;
    next();
  } catch (error) {
    return res.status(401).json({
      error: 'Token inválido o caducado'
    });
  }
}

// Protección adicional para las rutas administrativas.
function authAdmin(req, res, next) {
  auth(req, res, () => {
    if (req.user.role !== 'admin' || req.user.mfa !== true) {
      return res.status(403).json({
        error: 'Requiere autenticación administrativa con MFA'
      });
    }

    next();
  });
}

const HASH = p => crypto.createHash('md5').update(String(p)).digest('hex');


// Detecta contraseñas almacenadas con bcrypt.
const ES_BCRYPT = hash => /^\$2[aby]\$/.test(hash);

app.get('/api/salud', (req, res) => res.json({ ok: true, servicio: 'gymnebula-api' }));

// Devuelve el catálogo de clases y sus plazas disponibles.
app.get('/api/clases', asyncHandler(async (req, res) => {
  const [clases] = await db.query(
    'SELECT id, nombre, aforo, plazas_libres, horario FROM clases ORDER BY id'
  );

  res.json(clases);
}));

// Registro de clientes nuevos desde la app

app.post('/api/registro',limiteAutenticacion,asyncHandler(async (req, res) => {
  const { email, password, nombre } = req.body || {};

  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    !email.trim() ||
    password.length < 8 ||
    Buffer.byteLength(password, 'utf8') > 72
  ) {
    return res.status(400).json({
      error: 'Email o contraseña no válidos. La contraseña debe tener entre 8 y 72 bytes.'
    });
  }

  const [existe] = await db.query(
    'SELECT id FROM usuarios WHERE email = ?',
    [email.trim()]
  );

  if (existe.length) {
    return res.status(409).json({
      error: 'Ese email ya está registrado'
    });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await db.query(
    'INSERT INTO usuarios (email, password, nombre, role) VALUES (?,?,?,?)',
    [email.trim(), passwordHash, typeof nombre === 'string' ? nombre.trim() : '', 'cliente']
  );

  res.status(201).json({ ok: true });
}));



app.post('/api/login',limiteAutenticacion,asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};

  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({
      error: 'Email o contraseña no válidos'
    });
  }

  const [filas] = await db.query(
    `SELECT id, email, nombre, role, password,
            totp_enabled, totp_secret_enc
     FROM usuarios
     WHERE email = ?`,
    [email.trim()]
  );

  const u = filas[0];

  if (!u) {
    return res.status(401).json({
      error: 'Credenciales inválidas'
    });
  }

  let passwordCorrecta = false;

  if (ES_BCRYPT(u.password)) {
    passwordCorrecta = await bcrypt.compare(password, u.password);
  } else if (u.password === HASH(password)) {
    passwordCorrecta = true;

    // Migración automática del antiguo hash MD5 a bcrypt.
    const nuevoHash = await bcrypt.hash(password, 12);

    await db.query(
      'UPDATE usuarios SET password = ? WHERE id = ?',
      [nuevoHash, u.id]
    );
  }

  if (!passwordCorrecta) {
    return res.status(401).json({
      error: 'Credenciales inválidas'
    });
  }

  // Los administradores deben completar MFA.
  if (u.role === 'admin') {
    if (
      Number(u.totp_enabled) !== 1 ||
      !u.totp_secret_enc
    ) {
      return res.status(403).json({
        error: 'MFA no configurado. Acceso administrativo bloqueado.'
      });
    }

    // Token temporal: solo sirve para completar la verificación MFA.
    const challengeToken = jwt.sign(
      {
        sub: u.id,
        purpose: 'mfa_challenge'
      },
      CONFIG.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: '5m'
      }
    );

    return res.json({
      mfaRequired: true,
      challengeToken
    });
  }

  // Inicio de sesión normal para usuarios clientes.
  const token = jwt.sign(
    {
      sub: u.id,
      email: u.email,
      nombre: u.nombre,
      role: u.role,
      purpose: 'session'
    },
    CONFIG.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '24h'
    }
  );

  return res.json({
    token,
    usuario: {
      id: u.id,
      nombre: u.nombre,
      role: u.role
    }
  });
}));


app.post('/api/reservar', auth, asyncHandler(async (req, res) => {
  const valorClaseId = req.body && req.body.clase_id;

  // Validar el identificador de la clase.
  if (
    (typeof valorClaseId !== 'number' && typeof valorClaseId !== 'string') ||
    (typeof valorClaseId === 'string' && !/^[1-9]\d*$/.test(valorClaseId))
  ) {
    return res.status(400).json({ error: 'ID de clase no válido' });
  }

  const claseId = Number(valorClaseId);

  if (!Number.isSafeInteger(claseId) || claseId <= 0) {
    return res.status(400).json({ error: 'ID de clase no válido' });
  }

  const conexion = await db.getConnection();
  let transaccionIniciada = false;

  try {
    await conexion.beginTransaction();
    transaccionIniciada = true;

    // Bloquear la clase mientras comprobamos sus plazas.
    const [clases] = await conexion.query(
      'SELECT id, plazas_libres FROM clases WHERE id = ? FOR UPDATE',
      [claseId]
    );

    if (clases.length === 0) {
      await conexion.rollback();
      transaccionIniciada = false;
      return res.status(404).json({ error: 'Clase no encontrada' });
    }

    if (clases[0].plazas_libres <= 0) {
      await conexion.rollback();
      transaccionIniciada = false;
      return res.status(409).json({ error: 'No quedan plazas disponibles' });
    }

    // Descontar una plaza.
    await conexion.query(
      'UPDATE clases SET plazas_libres = plazas_libres - 1 WHERE id = ?',
      [claseId]
    );

    // Registrar la reserva.
    const [resultado] = await conexion.query(
      'INSERT INTO reservas (usuario_id, clase_id) VALUES (?, ?)',
      [req.user.sub, claseId]
    );

    await conexion.commit();
    transaccionIniciada = false;

    res.status(201).json({ id: resultado.insertId });

  } catch (error) {
    if (transaccionIniciada) {
      await conexion.rollback();
    }

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'Ya tienes una reserva para esta clase'
      });
    }

    throw error;

  } finally {
    conexion.release();
  }
}));

app.get('/api/reservas/:id', auth, asyncHandler(async (req, res) => {
  const reservaId = Number(req.params.id);

if (!Number.isInteger(reservaId) || reservaId <= 0) {
  return res.status(400).json({ error: 'ID de reserva no válido' });
}

const [filas] = await db.query(
  'SELECT r.id, r.clase_id, c.nombre, c.horario, r.usuario_id, u.email FROM reservas r ' +
  'JOIN clases c ON c.id = r.clase_id JOIN usuarios u ON u.id = r.usuario_id ' +
  'WHERE r.id = ? AND r.usuario_id = ?',
  [reservaId, req.user.sub]
);
  if (!filas.length) return res.status(404).json({ error: 'Reserva no encontrada' });
  res.json(filas[0]);
}));

// Diploma personalizado para la pared del gimnasio
// Escapa caracteres especiales para evitar inyección HTML.
function escapeHtml(valor) {
  return String(valor).replace(/[&<>"']/g, caracter => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#x27;'
  })[caracter]);
}

// Diploma personalizado con salida HTML segura.
app.get('/api/diploma', (req, res) => {
  const texto = String(req.query.texto || '').slice(0, 100);

  res.type('html').send(
    `<h2>Diploma ${escapeHtml(texto)}</h2><p>Emitido por GymNebula</p>`
  );
});


app.post('/api/admin/mfa/verify',limiteAutenticacion,asyncHandler(async (req, res) => {
  const { challengeToken, code } = req.body || {};

  if (
    typeof challengeToken !== 'string' ||
    typeof code !== 'string' ||
    !/^\d{6}$/.test(code)
  ) {
    return res.status(400).json({
      error: 'Solicitud MFA no válida'
    });
  }

  let payload;

  try {
    payload = jwt.verify(challengeToken, CONFIG.JWT_SECRET, {
      algorithms: ['HS256']
    });
  } catch (error) {
    return res.status(401).json({
      error: 'Desafío MFA caducado o no válido'
    });
  }

  if (
    payload.purpose !== 'mfa_challenge' ||
    !Number.isInteger(Number(payload.sub))
  ) {
    return res.status(401).json({
      error: 'Desafío MFA no válido'
    });
  }

  const [filas] = await db.query(
    `SELECT id, email, nombre, role,
            totp_secret_enc, totp_enabled
     FROM usuarios
     WHERE id = ?`,
    [payload.sub]
  );

  const u = filas[0];

  if (
    !u ||
    u.role !== 'admin' ||
    Number(u.totp_enabled) !== 1 ||
    !u.totp_secret_enc
  ) {
    return res.status(403).json({
      error: 'Cuenta administrativa sin MFA habilitado'
    });
  }

  let secreto;

  try {
    secreto = descifrarSecreto(u.totp_secret_enc);
  } catch (error) {
    console.error('Error al descifrar el secreto MFA');
    return res.status(500).json({
      error: 'No se pudo verificar el segundo factor'
    });
  }

  const codigoValido = await verificarCodigo(secreto, code);

  if (!codigoValido) {
    return res.status(401).json({
      error: 'Código MFA incorrecto'
    });
  }

  const token = jwt.sign(
    {
      sub: u.id,
      email: u.email,
      nombre: u.nombre,
      role: 'admin',
      mfa: true,
      purpose: 'session'
    },
    CONFIG.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '15m'
    }
  );

  return res.json({
    token,
    usuario: {
      id: u.id,
      nombre: u.nombre,
      role: 'admin'
    }
  });
}));

app.get('/api/admin/ingresos', authAdmin, (req, res) => {
  res.json({
    mes: 'noviembre',
    cuotas: 18450,
    reservasPremium: 214
  });
});
// Gestión centralizada y segura de errores.
app.use((err, req, res, next) => {
  console.error('Error interno:', err.message);

  if (res.headersSent) {
    return next(err);
  }

  res.status(500).json({
    error: 'Error interno del servidor'
  });
});
app.listen(CONFIG.PUERTO, '192.168.20.20', () => {
  console.log('gymnebula-api escuchando en 192.168.20.20:3000');
});
