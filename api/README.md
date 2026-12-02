# GymNebula — reservas de clases del gimnasio

> Proyecto académico de infraestructura segura.
> Ejecutar exclusivamente en un entorno de laboratorio aislado. No desplegar directamente en producción.

## 1. Arquitectura

La aplicación utiliza una arquitectura de dos capas:

**Navegador → Nginx (HTTPS y archivos estáticos) → API Node.js/Express → MariaDB**

Componentes:

- `web/`: aplicación web estática.
- `api/`: API REST, autenticación JWT y MFA para administración.
- MariaDB/MySQL: almacenamiento de usuarios, clases y reservas.
- Nginx: servidor web inverso, terminación TLS y publicación del frontend.
- UFW: filtrado de tráfico entre las redes.

### Segmentación de red del laboratorio

| Red | Dirección | Función |
|---|---|---|
| DMZ | `192.168.10.0/24` | Publicación del frontend |
| BACKEND | `192.168.20.0/24` | Comunicación entre frontend y API |
| MANAGEMENT | `192.168.30.0/24` | Administración de los servidores |

Direcciones principales:

| Equipo | Dirección |
|---|---|
| GYM-WEB, DMZ | `192.168.10.10` |
| GYM-WEB, BACKEND | `192.168.20.10` |
| GYM-WEB, MANAGEMENT | `192.168.30.10` |
| GYM-APP, BACKEND | `192.168.20.20` |
| GYM-APP, MANAGEMENT | `192.168.30.20` |
| Equipo de administración | `192.168.30.100` |

La API escucha en la dirección interna `192.168.20.20:3000`. MariaDB escucha únicamente en `127.0.0.1:3306`.

El acceso administrativo se restringe a la red de gestión y requiere autenticación multifactor.

## 2. Requisitos

- Ubuntu Server.
- Node.js 22 o superior.
- npm.
- MariaDB o MySQL compatible.
- Nginx.
- OpenSSL.
- Navegador web.
- Aplicación autenticadora compatible con TOTP para el administrador.

## 3. Instalación de la API

Desde el directorio `api/`:

### 3.1. Instalar dependencias

```bash
npm install
```

### 3.2. Configurar las variables de entorno

Crear un archivo `.env` local con estas variables:

```ini
JWT_SECRET=REEMPLAZAR_POR_UN_SECRETO_ALEATORIO
DB_HOST=127.0.0.1
DB_USER=gymnebula
DB_PASSWORD=CONTRASENA_DE_BASE_DE_DATOS
DB_NAME=gymnebula
PORT=3000
TOTP_ENC_KEY=CLAVE_HEXADECIMAL_ALEATORIA_DE_64_CARACTERES
```

Generar valores aleatorios seguros para `JWT_SECRET` y `TOTP_ENC_KEY`. La clave `TOTP_ENC_KEY` debe tener 64 caracteres hexadecimales.

Proteger el archivo:

```bash
chmod 600 .env
```

No subir nunca el archivo `.env` al repositorio.

### 3.3. Crear la base de datos

Importar `setup.sql` con una cuenta administrativa autorizada de MariaDB/MySQL:

```bash
sudo mariadb < setup.sql
```

Este archivo crea:

- La base de datos `gymnebula`.
- Las tablas `usuarios`, `clases` y `reservas`.
- Las restricciones de integridad.
- Las clases iniciales.

**Importante:** ejecutar `setup.sql` una sola vez en una instalación nueva. No importarlo sobre una instalación existente, ya que las instrucciones de inserción de clases podrían duplicar los datos.

No se incluyen usuarios ni contraseñas predeterminados en el repositorio.

### 3.4. Crear el usuario exclusivo de la API

Ejecutar como administrador de MariaDB/MySQL:

```sql
CREATE USER 'gymnebula'@'127.0.0.1'
IDENTIFIED BY 'SUSTITUIR_POR_UNA_CLAVE_ALEATORIA';

GRANT SELECT, INSERT ON gymnebula.*
TO 'gymnebula'@'127.0.0.1';

GRANT UPDATE (password, totp_secret_enc, totp_enabled)
ON gymnebula.usuarios
TO 'gymnebula'@'127.0.0.1';

GRANT UPDATE (plazas_libres)
ON gymnebula.clases
TO 'gymnebula'@'127.0.0.1';
```

La cuenta de la API dispone de permisos limitados y no utiliza el usuario `root`.

Configurar `DB_USER` y `DB_PASSWORD` en `.env` con las credenciales de esta cuenta.

Si la cuenta ya existe, no repetir `CREATE USER`: comprobar y ajustar sus permisos.

### 3.5. Crear el administrador

1. Crear una cuenta desde el formulario de registro de la aplicación.
2. Asignar el rol `admin` a esa cuenta mediante una operación administrativa autorizada en MariaDB.
3. Provisionar su secreto TOTP mediante el procedimiento local de configuración MFA.
4. Escanear el QR con una aplicación autenticadora.
5. Verificar el código de seis cifras y activar MFA.
6. Comprobar que el administrador puede iniciar sesión y acceder a las rutas administrativas.

No almacenar ni subir al repositorio códigos QR, secretos TOTP, códigos de recuperación o credenciales.

### 3.6. Iniciar la API

Desde `api/`:

```bash
npm start
```

El proceso utiliza las variables definidas en `.env`.

## 4. Configuración del frontend y Nginx

El frontend estático se encuentra en `web/`.

Nginx publica los archivos web y actúa como proxy inverso para las rutas `/api/`, enviando las peticiones a:

```text
http://192.168.20.20:3000
```

La configuración de laboratorio contempla:

- HTTPS mediante certificado TLS.
- Redirección de HTTP a HTTPS.
- TLS 1.2 y TLS 1.3.
- Ocultación de la versión de Nginx.
- Límite del tamaño de las peticiones.
- Cabeceras de seguridad HTTP.
- Restricción de acceso a `/api/admin/` desde el equipo de gestión.
- Denegación del acceso a archivos ocultos.

Comprobar la configuración antes de recargar Nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## 5. Seguridad implementada

### Autenticación y autorización

- Contraseñas nuevas almacenadas mediante bcrypt.
- Migración progresiva de hashes antiguos al iniciar sesión.
- JWT firmado con HS256.
- Comprobación del propósito del token.
- Comprobación de rol y MFA para operaciones administrativas.
- Tokens de sesión con caducidad.

### Autenticación multifactor

- MFA TOTP para administradores.
- Secretos TOTP cifrados mediante AES-256-GCM.
- Clave de cifrado independiente de la base de datos.
- Verificación de códigos de seis cifras.
- Token temporal para completar el segundo factor.

### API y base de datos

- Consultas SQL parametrizadas.
- Control de acceso a las reservas por usuario.
- Transacciones para evitar sobrereservas.
- Restricción de reservas duplicadas.
- Claves foráneas e integridad referencial.
- Validación de datos de entrada.
- Límite de intentos en registro, login y verificación MFA.
- Gestión controlada de errores.

### Infraestructura

- Segmentación en DMZ, BACKEND y MANAGEMENT.
- Política de firewall de denegación por defecto para conexiones entrantes.
- API accesible únicamente desde GYM-WEB en la red BACKEND.
- MariaDB enlazada exclusivamente a localhost.
- SSH limitado a la red de gestión.
- Nginx con HTTPS y cabeceras de seguridad.
- Acceso a las rutas administrativas restringido al equipo de gestión.

## 6. Rutas principales de la API

| Método | Ruta | Función |
|---|---|---|
| GET | `/api/salud` | Estado de la API |
| POST | `/api/registro` | Registro de usuario |
| POST | `/api/login` | Inicio de sesión |
| POST | `/api/admin/mfa/verify` | Verificación MFA |
| GET | `/api/clases` | Consulta de clases |
| POST | `/api/reservar` | Reserva autenticada |
| GET | `/api/reservas/:id` | Consulta de reserva propia |
| GET | `/api/diploma` | Generación de diploma |
| GET | `/api/admin/ingresos` | Datos administrativos protegidos |

## 7. Pruebas y auditoría de dependencias

Ejecutar desde `api/`:

### Comprobar sintaxis

```bash
node --check server.js
node --check auth.js
node --check mfa.js
```

### Ejecutar pruebas automatizadas

```bash
node --test
```

Las pruebas unitarias cubren:

- Validación de tokens JWT.
- Rechazo de tokens ausentes o manipulados.
- Separación entre autenticación de cliente y administrador.
- Comprobación de autorización MFA.
- Cifrado y descifrado de secretos TOTP.
- Rechazo de códigos con formato incorrecto.
- Generación de códigos QR para la configuración MFA.

### Auditar dependencias

```bash
npm audit
```

La auditoría de dependencias debe revisarse periódicamente.

## 8. Copias de seguridad

Las copias de seguridad de MariaDB pueden contener datos personales y hashes de contraseñas.

Deben:

- Guardarse fuera del repositorio.
- Tener permisos restrictivos.
- Almacenarse en una ubicación protegida.
- Protegerse también durante su transferencia.
- Probarse periódicamente mediante una restauración controlada.

No incluir copias de seguridad reales en el repositorio público ni en la entrega sin anonimizar los datos.

## 9. Limitaciones

- Proyecto académico de laboratorio, no destinado a desplegarse directamente en producción.
- La limitación de peticiones utiliza almacenamiento en memoria del proceso; en despliegues con varias instancias se necesitaría un almacén compartido.
- La configuración de MFA requiere una provisión inicial segura del administrador.
- El certificado TLS del laboratorio puede requerir instalación manual de confianza en los equipos cliente.
- Las pruebas unitarias no sustituyen las pruebas de integración, la auditoría de seguridad ni las pruebas de penetración.
- La auditoría de dependencias no garantiza por sí sola la ausencia de vulnerabilidades.

## 10. Uso académico

Este proyecto se desarrolla como práctica de infraestructura segura. Las pruebas de seguridad deben realizarse exclusivamente sobre las máquinas virtuales y redes aisladas del laboratorio.

No utilizar las técnicas de prueba contra sistemas ajenos o servicios públicos sin autorización expresa.
