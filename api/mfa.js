const crypto = require('crypto');
const {
  generateSecret,
  generate,
  verify,
  generateURI
} = require('otplib');
const QRCode = require('qrcode');

const ALGORITHM = 'aes-256-gcm';

function obtenerClave() {
  const valor = process.env.TOTP_ENC_KEY;

  if (!valor || !/^[a-f0-9]{64}$/i.test(valor)) {
    throw new Error('TOTP_ENC_KEY no está configurada correctamente');
  }

  return Buffer.from(valor, 'hex');
}

function cifrarSecreto(secreto) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, obtenerClave(), iv);

  const cifrado = Buffer.concat([
    cipher.update(secreto, 'utf8'),
    cipher.final()
  ]);

  return Buffer.concat([iv, cipher.getAuthTag(), cifrado]);
}

function descifrarSecreto(datos) {
  const buffer = Buffer.from(datos);

  if (buffer.length < 29) {
    throw new Error('Secreto TOTP cifrado no válido');
  }

  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const cifrado = buffer.subarray(28);

  const decipher = crypto.createDecipheriv(ALGORITHM, obtenerClave(), iv);
  decipher.setAuthTag(tag);

  return Buffer.concat([
    decipher.update(cifrado),
    decipher.final()
  ]).toString('utf8');
}

function generarSecreto() {
  return generateSecret();
}

async function verificarCodigo(secreto, codigo) {
  if (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo)) {
    return false;
  }

  try {
    const resultado = await verify({
      secret: secreto,
      token: codigo
    });

    return resultado.valid === true;
  } catch {
    return false;
  }
}

async function generarQR(email, secreto) {
  const otpauth = generateURI({
    issuer: 'GymNebula',
    label: email,
    secret: secreto
  });

  return QRCode.toDataURL(otpauth);
}

module.exports = {
  cifrarSecreto,
  descifrarSecreto,
  generarSecreto,
  verificarCodigo,
  generarQR
};
