
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

// Clave temporal exclusiva para estas pruebas.
// No utiliza ni modifica la clave MFA real del proyecto.
process.env.TOTP_ENC_KEY = crypto.randomBytes(32).toString('hex');

const {
  cifrarSecreto,
  descifrarSecreto,
  generarSecreto,
  verificarCodigo,
  generarQR
} = require('../mfa');

test('cifra y descifra correctamente un secreto TOTP', () => {
  const secreto = generarSecreto();
  const cifrado = cifrarSecreto(secreto);
  const descifrado = descifrarSecreto(cifrado);

  assert.notEqual(cifrado.toString('utf8'), secreto);
  assert.equal(descifrado, secreto);
});

test('rechaza un secreto cifrado manipulado', () => {
  const cifrado = cifrarSecreto(generarSecreto());
  cifrado[cifrado.length - 1] ^= 1;

  assert.throws(() => descifrarSecreto(cifrado));
});

test('rechaza códigos MFA con formato incorrecto', async () => {
  const secreto = generarSecreto();

  assert.equal(await verificarCodigo(secreto, '12345'), false);
  assert.equal(await verificarCodigo(secreto, '1234567'), false);
  assert.equal(await verificarCodigo(secreto, 'abcdef'), false);
});

test('genera un código QR de configuración MFA', async () => {
  const secreto = generarSecreto();
  const qr = await generarQR('prueba@gymnebula.local', secreto);

  assert.equal(typeof qr, 'string');
  assert.ok(qr.startsWith('data:image/png;base64,'));
});
