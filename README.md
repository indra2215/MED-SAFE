# MedSafe

MedSafe provides saved medication lists for family profiles and an interaction
checker that displays excerpts from FDA drug labels. The static frontend uses
Firebase Authentication and Firestore. The backend is a small FastAPI service.

## Deployment

- Frontend: [med-safe-one](https://med-safe-one.vercel.app), served from `frontend/`.
- Backend: a free Docker web service configured by the root-level `render.yaml`.
  Create a Render Blueprint from this repository and use the repository root
  for the Dockerfile and build context. The server listens on Render's `PORT`
  and the Blueprint checks `GET /health`.
- Set `BACKEND_URL` in `frontend/config.js` to the Render service URL before
  publishing the frontend. Publish `firestore.rules` and make sure
  `med-safe-one.vercel.app` is a Firebase Authentication authorized domain.
- The production CORS allowlist contains only `https://med-safe-one.vercel.app`.
  An optional `OPENFDA_API_KEY` environment variable sets the openFDA API key.

## API

| Method and path | Request and response |
|---|---|
| `GET /health` | Returns `{"status":"ok"}` without contacting openFDA. |
| `GET /drugs/search?q=ibu` | Returns `{"results":[...]}` with up to 10 generic or brand names beginning with the query. |
| `POST /interactions/check` | Accepts `{"drugs":["warfarin","ibuprofen"]}` and returns pair verdicts and label excerpts. |

See [data sources](docs/data-sources.md) for coverage, limits, and attribution.

## Local development

From the repository root in PowerShell:

```powershell
python -m pip install -r requirements.txt
$env:PORT = "8000"
$env:ALLOW_LOCAL_ORIGINS = "1"
python main.py
```

In a separate terminal, run `python -m http.server 5500 --bind 127.0.0.1 --directory frontend`.
Open `http://127.0.0.1:5500` and set `BACKEND_URL` in your local
`frontend/config.js` to `http://127.0.0.1:8000`. Local testing can also use
`http://localhost:3000` as the frontend origin.

Run the backend tests with `python -m unittest discover -s tests -v`.
