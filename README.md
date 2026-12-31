# Web (React + Vite): the chat app

## Setup

Requires Node.js 20+ and the backend running (see `../backend-api/README.md`).

```powershell
npm install
```

## Configure

Optional in local. `client-ui/.env` (gitignored) holds one variable, `APP_CONFIG`, a JSON object:

```powershell
Copy-Item .env.example .env
```

- `api_proxy_target`: where the dev server sends API calls (default `http://localhost:1000`).
- `api_url`: API address for a production build. The Docker build takes the `VITE_API_URL` build arg instead.

Add the app's address to the backend's `app.web_origins`.

### Google and Facebook sign-in

Nothing to set here: a button appears once the backend has its keys (`auth.google_client_ids`, `auth.facebook_app_id`). Register this app's address with each provider:

- Google Cloud console, **Authorized JavaScript origins**: the site's address. For local use, both `http://localhost` and `http://localhost:1001`.
- Meta app, **Facebook Login > Settings**: turn on **Login with the JavaScript SDK** and add the site to **Allowed Domains for the JavaScript SDK**. The site must use https.

## Run

```powershell
npm run dev
```

Opens on `http://localhost:1001`. Production build: `npm run build` (output in `dist/`).
