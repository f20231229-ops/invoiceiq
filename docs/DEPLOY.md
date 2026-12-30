# Deploying InvoiceIQ

One Docker image serves the UI and the API. It listens on `$PORT`, seeds its own database on first start, and runs in **replay mode** by default: the 33 sample invoices answer from recorded model responses, with no API key and no model cost. Anything else gets a clear message.

I could not deploy to Render or Fly from here, so the steps below are written from their documented flows. Button names can differ slightly. Run the local check first.

## 0. Check the image locally (2 minutes)

```bash
docker build -t invoiceiq .
docker run --rm -p 9090:9090 -e PORT=9090 -e ACCESS_PASSPHRASE=letmein invoiceiq
```

Open http://localhost:9090. You should see the Process page with the badge "Recorded answers (live model locked)" and a "Unlock live model" button. Run H1: it finishes in about 3 seconds and says Approved.

## 1. Put the code on GitHub (both options need this, Render directly, Fly optionally)

1. Open https://github.com/new. Repository name: `invoiceiq`. Choose Private or Public. Leave "Add a README" unchecked. Click **Create repository**.
2. In the project folder (if you got the project as a zip there is no git history yet, so run `git init && git add -A && git commit -m "InvoiceIQ"` first):
   ```bash
   git remote add origin https://github.com/<your-user>/invoiceiq.git
   git branch -M main
   git push -u origin main
   ```
3. Check that `data/replay_cache/` is on GitHub (it holds the recorded answers). Check that `.env` is **not**: it must never be pushed.

## 2A. Render (free, easiest)

1. Go to https://render.com and click **Get Started**. Sign up with **GitHub**.
2. In the dashboard click **New +** (top right), then **Blueprint**.
3. Click **Connect** next to your `invoiceiq` repository. If it is not listed, click **Configure account** and grant Render access to that repository, then come back.
4. Render reads `render.yaml` and shows one web service, `invoiceiq`, on the free plan. Click **Apply** (or **Deploy Blueprint**).
5. Wait for the first build, about 5 to 8 minutes. Click the service name `invoiceiq`, then **Logs**. It is ready when you see `Uvicorn running on http://0.0.0.0:10000`.
6. Copy the URL at the top of the service page (`https://invoiceiq-xxxx.onrender.com`). Open `<url>/api/health`. You should see `"status":"ok"` and `"mode":"replay"`.
7. **Read the passphrase.** On the service page click **Environment**. Find `ACCESS_PASSPHRASE`, click the eye icon (Show) and copy the value. To choose your own, click **Edit**, type it, **Save**. Render redeploys.
8. Open the URL, click **Unlock live model**, paste the passphrase. The button turns green. Without it, visitors can run the samples but cannot reset the demo, edit rules, or use a live model.

Optional, to let unlocked users read new documents with the live model: **Environment** → **Add Environment Variable** → key `LLM_API_KEY`, value your OpenRouter key → **Save changes**. Keep `LLM_MODE=replay`. A locked visitor still gets recorded answers only.

Free-plan behaviour to know about:
- The service **sleeps after about 15 minutes without traffic**. The next visit takes 30 to 60 seconds to wake. Open the URL a few minutes before a demo.
- There is **no persistent disk**. On every restart or deploy the database is rebuilt and seeded, so the app is never empty, but processed runs and rule edits are lost. That is intended for a demo.
- Uploaded files are stored on that temporary disk too.

## 2B. Fly.io

Fly asks for a payment card and bills small usage. Check https://fly.io/docs/about/pricing/ before you start.

1. Install the CLI: https://fly.io/docs/flyctl/install/ . Then:
   ```bash
   fly auth signup        # or: fly auth login
   ```
2. Pick a unique app name and put it in `fly.toml` (replace `invoiceiq-CHANGE-ME`). Optionally change `primary_region` (`fly platform regions` lists them).
3. Create the app without deploying:
   ```bash
   fly launch --no-deploy --copy-config
   ```
   If it asks "Would you like to copy its configuration to the new app?" answer **yes**. Decline a Postgres or Redis database if offered.
4. Set the secrets (they are not stored in the repo):
   ```bash
   fly secrets set ACCESS_PASSPHRASE="choose-a-long-phrase"
   fly secrets set LLM_API_KEY="sk-or-..."      # optional
   ```
5. Deploy:
   ```bash
   fly deploy
   ```
6. Open it with `fly open`, or check `fly status` and `fly logs`. `https://<app-name>.fly.dev/api/health` should return `"status":"ok"`.

The machine stops when idle and starts on the next request (a few seconds). There is no volume, so the database is reseeded at each start.

## 3. Before a demo

1. Open the URL and wait for the Process page (wakes a sleeping free instance).
2. Click **Unlock live model**, enter the passphrase.
3. Press **Alt+R** to reset the demo state (needs the passphrase).
4. Run H1 once to confirm. Then follow `docs/demo-script.md`.

## Settings reference

| Variable | Default in the image | Meaning |
|---|---|---|
| `PORT` | `8080` (the host sets it) | Port to listen on |
| `LLM_MODE` | `replay` | `replay`: recorded answers first. A miss calls the live model only if a key is set and the visitor is unlocked. |
| `ACCESS_PASSPHRASE` | unset | If set, the passphrase is required to use the live model, reset the demo, and edit rules. If unset, those are open. |
| `LLM_API_KEY` | unset | OpenRouter key for live reading of new documents |
| `MAX_UPLOAD_MB` | `5` | Upload size limit (413 above it) |
| `MAX_PAGES` | `10` | PDF page limit |
| `AS_OF_DATE` | `2026-12-26` | "Today" for the date rules, so the 2026 samples stay valid |
| `STAGE_PACE_MS` | `350` | Pause before each stage so the live view is watchable. Not counted in timings. |

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| First page load takes up to a minute | Free instance was asleep. Wait, then reload. |
| "This copy answers from recorded responses…" | The file is not one of the samples. Use a sample, or unlock and set `LLM_API_KEY`. |
| "This action needs the access passphrase" | Click **Unlock live model** in the header. |
| Render build fails at the UI step | Open **Logs**. Usually a transient npm download. Click **Manual Deploy** → **Deploy latest commit**. |
| Health check fails on Render | Confirm the service uses `PORT` from Render (do not set `PORT` yourself) and that `/api/health` opens. |
| Live model is slow or returns 429 | Free OpenRouter models are rate-limited (see docs/SETUP.md). Use recorded answers for the demo. |
| Runs and rule edits disappeared | The free plan has no disk. The app reseeded after a restart. |

## Security notes

- The passphrase is a shared secret sent in a header over HTTPS. It protects against casual misuse, not against a determined attacker. Do not reuse a real password.
- `.env`, `ACCESS_PASSPHRASE` and `LLM_API_KEY` are never baked into the image (`.dockerignore` excludes `.env`).
- All data is synthetic. Do not put real invoices on a public demo.
- Uploads are limited by size and page count, must start with the PDF signature, and are opened by a parser only.
