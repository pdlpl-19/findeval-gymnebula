# Pruebas funcionales de GymNebula

Entorno: laboratorio aislado VMware.
Fecha: 03/12/2026.

| Prueba | Resultado esperado | Resultado |
|---|---|---|
| Registro de usuario | Cuenta creada correctamente | CORRECTO |
| Inicio de sesión de cliente | Acceso a la aplicación | CORRECTO |
| Listado de clases | Muestra las clases disponibles | CORRECTO |
| Reserva de clase | Reserva creada | CORRECTO |
| Reserva duplicada | HTTP 409, sin duplicar reserva | CORRECTO |
| Consulta de reserva propia | HTTP 200 | CORRECTO |
| Consulta de reserva ajena | HTTP 404 | CORRECTO |
| Acceso administrativo sin permisos | HTTP 403 | CORRECTO |
| Inicio de sesión administrativo | Solicita segundo factor TOTP | CORRECTO |
| Verificación MFA | Acceso administrativo autorizado | CORRECTO |
| HTTPS | Certificado y cabeceras de seguridad | CORRECTO |

Las pruebas se realizaron manualmente en el entorno de laboratorio.
