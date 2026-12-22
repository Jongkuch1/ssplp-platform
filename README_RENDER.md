# Deploying SSPLP to Render

One Render Web Service runs the API and all the pages.

- In Render dashboard → New → Web Service → Connect your GitHub repo.
- Branch: `main`
- Root Directory: leave empty. The root `package.json` also installs the backend's packages.
- Build Command: `npm install`
- Start Command: `npm start`
- Environment:
  - Add `MONGODB_URI` with your MongoDB connection string.
  - Add `JWT_SECRET`, a long random value. Sign-in does not work without it.
  - Add `NODE_ENV` with the value `production`.

Notes:
- The backend listens on `process.env.PORT || 5000`. Render provides `PORT` automatically.
- Health check path: `GET /api/health` returns `"status": "OK"`, or an error (503) when the database cannot be reached.

Optional: `render.yaml` (Infrastructure-as-code)

You can create a `render.yaml` to declare the service configuration. A minimal example (customize names and region):

```yaml
services:
  - type: web
    name: ssplp-platform
    runtime: node
    region: oregon
    branch: main
    buildCommand: "npm install"
    startCommand: "npm start"
    plan: free
    repo: https://github.com/Jongkuch1/ssplp-platform
```

Troubleshooting
- If deployment fails, open the Render deploy logs (Dashboard → your service → Events / Logs) and look for build errors and `postinstall` output.
- Common issue: missing `MONGODB_URI` or other environment variables — add them in Render's Environment tab.
- If you previously pushed `node_modules` to the repo, make sure `.gitignore` contains `node_modules/` (already added) and that you removed tracked `node_modules` (already done).

Local testing commands

```bash
# from repo root, with your settings in backend/.env
npm install
npm start
```
