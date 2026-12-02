# Informe de auditoría de seguridad – GymNebula

## 1. Datos generales

- **Proyecto:** GymNebula
- **Tipo:** Aplicación web SPA con API REST y base de datos MariaDB.
- **Alcance:** Auditoría del código original y verificación de las correcciones.
- **Entorno:** Laboratorio aislado VMware.
- **Fecha:** Diciembre de 2026.
- **Repositorio de trabajo:** https://github.com/pdlpl-19/findeval-gymnebula

## 2. Arquitectura y segmentación

La infraestructura se divide en tres redes:

| Red | Dirección | Función |
|---|---|---|
| DMZ | 192.168.10.0/24 | Acceso web mediante Nginx |
| BACKEND | 192.168.20.0/24 | Comunicación entre Nginx, API y base de datos |
| MANAGEMENT | 192.168.30.0/24 | Administración SSH y acceso administrativo |

### Máquinas

| Máquina | Dirección | Función |
|---|---|---|
| GYM-WEB | 192.168.10.10 | Nginx y frontend |
| GYM-APP | 192.168.20.20 | API Node.js y MariaDB |
| Windows | 192.168.30.100 | Equipo de administración |

La API escucha en la interfaz BACKEND y MariaDB únicamente en localhost.

## 3. Metodología

Se comparó el código original de `upstream/main` con la versión corregida del fork.

Para cada hallazgo se identifican:
- Origen de la vulnerabilidad.
- Componente afectado.
- Severidad estimada.
- Prueba realizada.
- Medida correctora.
- Verificación posterior.


## 4. Hallazgos de seguridad

### GN-01. Almacenamiento inseguro de contraseñas

- **Severidad:** Alta.
- **Origen:** API, autenticación.
- **Fuente:** Contraseña recibida durante el registro.
- **Sumidero:** Almacenamiento del hash MD5 en la columna `usuarios.password`.
- **Riesgo:** MD5 no es adecuado para almacenar contraseñas y facilita ataques de diccionario ante una filtración.
- **Corrección:** Uso de bcrypt con factor de coste 12. Se mantiene una migración controlada de hashes MD5 heredados al iniciar sesión.
- **Verificación:** Se comprobaron cuentas nuevas en MariaDB y sus hashes comienzan por `$2b$`, con longitud de 60 caracteres.

### GN-02. Escalada de privilegios durante el registro

- **Severidad:** Crítica.
- **Origen:** Endpoint `POST /api/registro`.
- **Fuente:** Campo `role` enviado por el usuario.
- **Sumidero:** Inserción del rol recibido directamente en la base de datos.
- **Riesgo:** Un usuario podía intentar registrarse con privilegios de administrador.
- **Corrección:** El registro solo acepta email, nombre y contraseña. El rol se asigna en el servidor.
- **Verificación:** Se envió una petición de registro incluyendo `role: admin`. La cuenta creada quedó con rol `cliente`.

### GN-03. Acceso indebido a reservas de otros usuarios (IDOR)

- **Severidad:** Alta.
- **Origen:** Endpoint `GET /api/reservas/:id`.
- **Fuente:** Identificador de reserva proporcionado en la URL.
- **Sumidero:** Consulta SQL que originalmente filtraba solo por el identificador de reserva.
- **Riesgo:** Un usuario podía consultar reservas pertenecientes a otras cuentas.
- **Corrección:** La consulta comprueba simultáneamente el identificador de reserva y el identificador del usuario autenticado.
- **Verificación:** El propietario obtuvo HTTP 200 y otro usuario obtuvo HTTP 404 al consultar la misma reserva.

### GN-04. Acceso administrativo sin segundo factor

- **Severidad:** Alta.
- **Origen:** Autenticación y endpoint administrativo.
- **Fuente:** Token JWT y rol del usuario.
- **Sumidero:** Autorización basada únicamente en el rol `admin`.
- **Riesgo:** El compromiso de una contraseña administrativa podía permitir el acceso al panel.
- **Corrección:** MFA mediante TOTP, token temporal de desafío y token de sesión administrativo con atributo `mfa: true`.
- **Verificación:** Se completó el inicio de sesión administrativo con TOTP. Una cuenta cliente recibió HTTP 403 al consultar el endpoint administrativo.

### GN-05. Inyección de plantilla y contenido HTML no seguro

- **Severidad:** Alta.
- **Origen:** Endpoint `GET /api/diploma`.
- **Fuente:** Parámetro `texto` recibido por URL.
- **Sumidero:** Generación de HTML mediante interpolación directa en una plantilla EJS.
- **Riesgo:** El contenido controlado por el usuario podía alterar el HTML generado y provocar inyección de plantilla.
- **Corrección:** Eliminación de EJS en este endpoint y escape explícito de caracteres HTML.
- **Verificación:** Una prueba con `<b>PRUEBA AUDITORIA</b>` devolvió `&lt;b&gt;PRUEBA AUDITORIA&lt;/b&gt;`.

### GN-06. Política CORS permisiva

- **Severidad:** Alta.
- **Origen:** Middleware CORS original.
- **Fuente:** Cabecera `Origin` de las peticiones.
- **Sumidero:** Respuesta con origen comodín y credenciales habilitadas.
- **Riesgo:** Política de acceso entre orígenes demasiado permisiva.
- **Corrección:** Eliminación de la política CORS global. Frontend y API se sirven bajo el mismo origen mediante Nginx.
- **Verificación:** Se comprobó que no permanecen cabeceras CORS permisivas ni middleware CORS en `server.js`.

### GN-07. Divulgación de errores internos

- **Severidad:** Media.
- **Origen:** Middleware de gestión de errores.
- **Fuente:** Excepciones generadas por la aplicación.
- **Sumidero:** Respuesta HTTP que originalmente incluía el mensaje y la pila del error.
- **Riesgo:** Revelación de rutas, detalles internos y estructura de la aplicación.
- **Corrección:** Respuesta genérica al cliente y registro limitado del mensaje en el servidor.
- **Verificación:** Se comprobó que el middleware no devuelve `err.stack` ni la pila de ejecución.

### GN-08. Reservas sin control transaccional de aforo

- **Severidad:** Alta.
- **Origen:** Endpoint `POST /api/reservar`.
- **Fuente:** Identificador de clase enviado por el usuario.
- **Sumidero:** Inserción directa de reservas sin bloqueo ni comprobación atómica de plazas.
- **Riesgo:** Sobreventa de plazas y reservas duplicadas.
- **Corrección:** Transacción SQL, bloqueo de fila con `SELECT ... FOR UPDATE`, comprobación de aforo, restricciones de integridad y control de duplicados.
- **Verificación:** La primera reserva devolvió HTTP 201 y el intento duplicado HTTP 409. La plaza libre solo se decrementó una vez.

### GN-09. Secretos y credenciales incrustados en el código

- **Severidad:** Crítica.
- **Origen:** Archivo original `config.js`.
- **Fuente:** Secretos JWT y credenciales de MariaDB escritos como literales.
- **Sumidero:** Configuración de autenticación y conexión a base de datos.
- **Riesgo:** Exposición de credenciales mediante el repositorio.
- **Corrección:** Uso de variables de entorno en `.env`, exclusión mediante `.gitignore` y permisos restrictivos del archivo.
- **Verificación:** Se comprobó que los valores se leen desde `process.env`, que `.env` está ignorado por Git y que no está versionado.

### GN-10. Cuentas de demostración con contraseñas conocidas

- **Severidad:** Alta.
- **Origen:** Archivo original `setup.sql`.
- **Fuente:** Registros de usuarios insertados durante la inicialización.
- **Sumidero:** Creación de cuentas con credenciales de demostración conocidas.
- **Riesgo:** Acceso no autorizado mediante cuentas predecibles.
- **Corrección:** Eliminación de los registros de demostración del script de inicialización.
- **Verificación:** Se comprobó que `setup.sql` ya no contiene inserciones de usuarios de demostración.

## 5. Pruebas técnicas complementarias

### 5.1. Pruebas automatizadas

Se han implementado pruebas unitarias con el módulo nativo `node:test`.

Cobertura comprobada:
- Validación de tokens JWT.
- Rechazo de tokens ausentes, manipulados o caducados.
- Separación entre tokens de desafío MFA y tokens de sesión.
- Control del rol administrativo.
- Exigencia de MFA para las operaciones administrativas.
- Cifrado y descifrado de secretos TOTP.
- Rechazo de códigos con formato incorrecto.
- Generación de códigos QR para configurar el autenticador.

**Resultado:** 12 pruebas superadas y 0 fallidas.

Comando utilizado:

    npm test

### 5.2. Análisis de dependencias

Se ejecutó:

    npm audit

**Resultado:** 0 vulnerabilidades conocidas en las dependencias auditadas.

### 5.3. Limitación de intentos de autenticación

Se configuró limitación de peticiones para registro, inicio de sesión y verificación MFA.

La prueba manual obtuvo respuestas HTTP 400 para intentos con credenciales incorrectas y HTTP 429 al superar el límite configurado.

### 5.4. Protección de comunicaciones

- HTTPS habilitado en Nginx.
- TLS 1.2 y TLS 1.3.
- Certificado local del laboratorio.
- Cabeceras HSTS, X-Content-Type-Options, X-Frame-Options y Referrer-Policy.
- Ocultación de la versión de Nginx.
- Redirección de HTTP a HTTPS.

### 5.5. Restricción de acceso a servicios

- MariaDB escucha únicamente en `127.0.0.1:3306`.
- API Node.js escucha en `192.168.20.20:3000`.
- UFW aplica política de entrada predeterminada `deny`.
- El acceso SSH está restringido al equipo de gestión.
- Nginx publica el frontend y actúa como proxy inverso de la API.
- El acceso a las rutas administrativas está restringido en Nginx y protegido también por autenticación y MFA en la API.

## 6. Limitaciones conocidas

- El certificado TLS es autofirmado y está instalado como certificado de confianza únicamente en el entorno de laboratorio.
- El limitador de peticiones utiliza almacenamiento en memoria; no está diseñado para despliegues distribuidos con varias instancias.
- La migración MD5 se conserva exclusivamente para facilitar la actualización de cuentas heredadas. Las cuentas nuevas utilizan bcrypt.
- Las pruebas de concurrencia de reservas a gran escala no se han realizado.
- La infraestructura y las credenciales están destinadas exclusivamente al laboratorio.

## 7. Conclusión

La auditoría identificó diez hallazgos en la versión original de GymNebula. Se aplicaron medidas correctoras en autenticación, autorización, almacenamiento de contraseñas, protección de datos, gestión de reservas, configuración de red y exposición de errores.

Las correcciones se verificaron mediante pruebas automatizadas y comprobaciones manuales de integración y configuración.

El resultado es una aplicación reforzada y segmentada para su evaluación en un entorno de laboratorio. No debe considerarse una certificación de seguridad ni desplegarse directamente en producción sin pruebas adicionales.

Las pruebas se realizaron exclusivamente en el laboratorio autorizado.
