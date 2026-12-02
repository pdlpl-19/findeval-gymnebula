
const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const crearAutenticacion = require('../auth');

const SECRET = 'clave-exclusiva-para-pruebas-automatizadas';
const { auth, authAdmin } = crearAutenticacion(SECRET);

function ejecutarMiddleware(middleware, token) {
  const req = {
    headers: token
      ? { authorization: `Bearer ${token}` }
      : {}
  };

  const resultado = {
    status: 200,
    body: null,
    next: false
  };

  const res = {
    status(codigo) {
      resultado.status = codigo;
      return this;
    },
    json(datos) {
      resultado.body = datos;
      return this;
    }
  };

  middleware(req, res, () => {
    resultado.next = true;
    resultado.user = req.user;
  });

  return resultado;
}

function crearToken(datos) {
  return jwt.sign(datos, SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m'
  });
}

test('rechaza peticiones sin token', () => {
  const resultado = ejecutarMiddleware(auth, null);
  assert.equal(resultado.status, 401);
  assert.equal(resultado.next, false);
});

test('acepta un token válido de cliente', () => {
  const token = crearToken({
    sub: 10,
    role: 'cliente',
    purpose: 'session'
  });

  const resultado = ejecutarMiddleware(auth, token);
  assert.equal(resultado.next, true);
  assert.equal(resultado.user.role, 'cliente');
});

test('rechaza un token de desafío MFA como sesión', () => {
  const token = crearToken({
    sub: 7,
    purpose: 'mfa_challenge'
  });

  const resultado = ejecutarMiddleware(auth, token);
  assert.equal(resultado.status, 401);
});

test('rechaza un cliente en rutas administrativas', () => {
  const token = crearToken({
    sub: 10,
    role: 'cliente',
    purpose: 'session'
  });

  const resultado = ejecutarMiddleware(authAdmin, token);
  assert.equal(resultado.status, 403);
});

test('rechaza un administrador sin MFA', () => {
  const token = crearToken({
    sub: 7,
    role: 'admin',
    mfa: false,
    purpose: 'session'
  });

  const resultado = ejecutarMiddleware(authAdmin, token);
  assert.equal(resultado.status, 403);
});

test('acepta un administrador con MFA', () => {
  const token = crearToken({
    sub: 7,
    role: 'admin',
    mfa: true,
    purpose: 'session'
  });

  const resultado = ejecutarMiddleware(authAdmin, token);
  assert.equal(resultado.next, true);
  assert.equal(resultado.user.role, 'admin');
});

test('rechaza tokens manipulados', () => {
  const token = crearToken({
    sub: 10,
    role: 'cliente',
    purpose: 'session'
  });

  const manipulado = token.slice(0, -3) + 'abc';
  const resultado = ejecutarMiddleware(auth, manipulado);

  assert.equal(resultado.status, 401);
});
test('rechaza un administrador con MFA pero sin propósito de sesión', () => {
  const token = crearToken({
    sub: 7,
    role: 'admin',
    mfa: true,
    purpose: 'mfa_challenge'
  });

  const resultado = ejecutarMiddleware(authAdmin, token);
  assert.equal(resultado.status, 401);
  assert.equal(resultado.next, false);
});
