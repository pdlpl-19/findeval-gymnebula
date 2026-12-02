
const jwt = require('jsonwebtoken');

function crearAutenticacion(jwtSecret) {
  function auth(req, res, next) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;

    if (!token) {
      return res.status(401).json({
        error: 'Falta el token de sesión'
      });
    }

    try {
      const payload = jwt.verify(token, jwtSecret, {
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

  return { auth, authAdmin };
}

module.exports = crearAutenticacion;
