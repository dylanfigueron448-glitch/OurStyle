# OurStyle

Base de un asistente de chat para iOS con API REST propia. Incluye ayuda general para redactar, explicar, traducir, resumir, planificar y programación. El modelo real se conecta desde el servidor; este proyecto no incluye ni entrena un modelo y no ejecuta acciones externas por su cuenta.

Créditos de la app: **@DylanXIT**.

## API

Requiere Node.js 20.6 o posterior. Copia `api/.env.example` a `api/.env` y configura:

- `OURSTYLE_API_KEY`: secreto de cliente que se valida en cada petición.
- `MODEL_API_URL`, `MODEL_API_KEY`, `MODEL_NAME`: endpoint de inferencia compatible con el formato de chat de OpenAI.
- `PORT`: puerto HTTP (por defecto 3000).

La API de OurStyle expone:

- `GET /healthz`: estado del servidor y si el modelo está configurado.
- `POST /v1/chat`: acepta `{"message":"Hola","history":[{"role":"user","content":"..."}]}` y devuelve `{"reply":"..."}`.

Ejecuta `cd api && npm test` para las pruebas, y `npm start` para iniciar el servidor. No subas `.env`, claves de modelo ni el secreto de la API al repositorio. En producción, sirve la API detrás de HTTPS y reemplaza la clave compartida por autenticación individual con límites por usuario.

## Web

La web estática se sirve desde el mismo origen que la API. Tras configurar `api/.env`, inicia el servidor con `cd api && npm start` y abre `http://localhost:3000`. Entra en configuración e introduce `OURSTYLE_API_KEY`; el navegador la conserva solo en `sessionStorage`. Para producción, publica web y API bajo el mismo origen usando HTTPS.

## App iOS

Abre `ios/OurStyle.xcodeproj` en Xcode y selecciona tu equipo de firma para el target `OurStyle`. En la app, introduce la URL base de la API (sin `/v1/chat`) y la clave `OURSTYLE_API_KEY`; la clave del dispositivo se guarda en el llavero.

Este entorno Linux no incluye Xcode ni el SDK de iOS, por lo que no puede compilar ni firmar un `.ipa`. La generación del IPA requiere Xcode en macOS y un perfil/certificado de firma válidos.
