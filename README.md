# OurStyle

OurStyle es un asistente de chat para web e iOS con API REST propia. Ayuda a redactar, explicar, traducir, resumir, planificar y crear proyectos de software como webs, apps y bots. Los proyectos generados deben incluir créditos visibles a **OurStyle**. El modelo se conecta desde el servidor; este proyecto no incluye ni entrena un modelo y no ejecuta acciones externas por su cuenta.

Créditos de la app: **@DylanXIT**.

## API

Requiere Node.js 20.6 o posterior. Copia `api/.env.example` a `api/.env` y configura:

- `MODEL_API_URL`, `MODEL_API_KEY`, `MODEL_NAME`: endpoint de inferencia compatible con el formato de chat de OpenAI.
- `PORT`: puerto HTTP (por defecto 3000).
- `TRUST_PROXY`: actívalo solo si la API está detrás de un proxy confiable (Render lo configura en el Blueprint).

La API de OurStyle expone:

- `GET /healthz`: estado del servidor y si el modelo está configurado.
- `POST /v1/chat`: no requiere clave del visitante; acepta `{"message":"Hola","history":[{"role":"user","content":"..."}]}` y devuelve `{"reply":"..."}`.

Configura `MODEL_API_URL`, `MODEL_API_KEY` y `MODEL_NAME` en el entorno privado del servidor. Ejecuta `cd api && npm test` para las pruebas, y `npm start` para iniciar el servidor. No subas `.env` ni claves de modelo al repositorio. El endpoint público aplica un límite de cinco solicitudes por minuto por dirección IP.

## Web

La web estática se sirve desde el mismo origen que la API. Tras configurar `api/.env`, inicia el servidor con `cd api && npm start` y abre `http://localhost:3000`. Los visitantes no necesitan claves; el secreto del modelo permanece en el servidor. Para producción, publica web y API bajo el mismo origen usando HTTPS.

### Publicar en Render

La raíz del proyecto incluye `render.yaml` para crear un servicio web de Render que sirve la web y la API juntas. En Render, crea un **Blueprint** y conecta esta repo. Render pedirá `MODEL_API_URL`, `MODEL_API_KEY` y `MODEL_NAME`; introduce ahí los datos de tu proveedor, nunca en GitHub. Los visitantes podrán usar la web sin claves. El servicio gratuito puede tardar en despertar después de estar inactivo.

## App iOS

Abre `ios/OurStyle.xcodeproj` en Xcode y selecciona tu equipo de firma para el target `OurStyle`. En la app, introduce la URL base de la API (sin `/v1/chat`); no hace falta una clave en el dispositivo.

Este entorno Linux no incluye Xcode ni el SDK de iOS, por lo que no puede compilar ni firmar un `.ipa`. La generación del IPA requiere Xcode en macOS y un perfil/certificado de firma válidos.
