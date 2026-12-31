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

## Run

```powershell
npm run dev
```

Opens on `http://localhost:1001`. Production build: `npm run build` (output in `dist/`).
