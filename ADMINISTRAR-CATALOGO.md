# Edición privada del catálogo

Panel: https://vitalife360dentalweb.netlify.app/catalogo-optica/admin/

El panel permite editar precio del armazón en USD, ancho de lente, puente, largo de varilla en mm y disponibilidad. Los demás datos y fotografías se mantienen en el proyecto. El botón Guardar y publicar modifica las fichas directamente, sin volver a subir archivos.

## Activación inicial por el propietario

1. Abrir `/catalogo-optica/admin/activar.html` y elegir una contraseña de al menos 12 caracteres. Se deriva una configuración PBKDF2 en el navegador; la contraseña no sale de esa pantalla.
2. Copiar la configuración generada. En el proyecto Netlify `vitalife360dentalweb`, ir a Project configuration → Environment variables → Add a variable → Import from a .env file.
3. Pegar esa configuración y activar el ámbito Functions (o All scopes), contexto Production. Importar sin borrar otras variables.
4. Volver a desplegar desde Deploys → Trigger deploy. Entrar al panel con la contraseña elegida.

Nunca pegar la contraseña ni la configuración privada en chats o en GitHub. Para desactivar el acceso, retirar `VITALIFE_ADMIN_PASSWORD_HASH` de Netlify y volver a desplegar. Para cambiarla, repetir la activación; las sesiones anteriores dejan de ser válidas.

## Datos y despliegue

- La colección base permanece en `catalogo-optica/products.json` y las imágenes en sus carpetas actuales.
- Las ediciones se guardan en el almacén persistente Netlify Blobs `vitalife-catalog-production`, clave `catalog`; sobreviven a nuevos despliegues.
- Descargar respaldo desde el panel antes de realizar cambios grandes. Es un JSON con la colección y los datos guardados; no incluye claves ni contraseñas.
- API: `/.netlify/functions/catalog`. Lectura pública solo de campos de producto; escritura requiere cookie segura, sesión y origen válidos. Hay validación numérica, límite de intentos de acceso y bloqueo de sobrescrituras concurrentes.
- `npm test` ejecuta pruebas de permisos, validación y conflictos. `npm run build` prepara `dist` sin funciones, documentos, secretos ni archivos de configuración públicos.
- Desplegar mediante GitHub y Netlify: un ZIP estático arrastrado a Netlify no configura las funciones ni su almacenamiento.
- Las fotos respetan la referencia de color Vogue definida en `catalogo-optica/AGENTS.md`.
