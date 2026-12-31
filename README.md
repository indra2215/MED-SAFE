# MedSafe

MedSafe provides saved medication lists for family profiles and an interaction
checker that displays excerpts from FDA drug labels. The static frontend uses
Firebase Authentication and Firestore. The backend is a small FastAPI service.

## Deployment

- Deploy this repository through the existing [med-safe-one](https://med-safe-one.vercel.app)
  Vercel project. Use the repository root as the project root and `frontend/`
  as the output directory. The root `vercel.json` routes the three API endpoints
  to the Python ASGI function in `api/index.py`.
- The frontend uses the same-origin `/api` prefix from `frontend/config.js`.
  Publish `firestore.rules` and make sure `med-safe-one.vercel.app` is a
  Firebase Authentication authorized domain.
- The production CORS allowlist contains only `https://med-safe-one.vercel.app`.
  An optional `OPENFDA_API_KEY` environment variable sets the openFDA API key on Vercel.
- `Dockerfile` and `render.yaml` are retained for reference and are unused by this deployment.

## API

| Method and path | Request and response |
|---|---|
| `GET /api/health` | Returns `{"status":"ok"}` without contacting openFDA. |
| `GET /api/drugs/search?q=ibu` | Returns `{"results":[...]}` with up to 10 generic or brand names beginning with the query. |
| `POST /api/interactions/check` | Accepts two to six names, such as `{"drugs":["warfarin","ibuprofen"]}`, and returns pair verdicts and label excerpts. |

See [data sources](docs/data-sources.md) for coverage, limits, and attribution.

## Local development

Run `vercel dev` from the repository root to serve the frontend and function
together at `http://localhost:3000`. For API-only testing in PowerShell:

```powershell
python -m pip install -r requirements.txt
$env:ALLOW_LOCAL_ORIGINS = "1"
python -m uvicorn api.index:app --host 127.0.0.1 --port 8000
```

Check `http://127.0.0.1:8000/api/health`. Setting `ALLOW_LOCAL_ORIGINS=1`
also allows cross-origin calls from `http://localhost:3000` and
`http://127.0.0.1:5500`. Run tests with `python -m unittest discover -s tests -v`.

## After deploying

Run these against the existing production domain:

```sh
curl -fsS https://med-safe-one.vercel.app/api/health
curl -fsS 'https://med-safe-one.vercel.app/api/drugs/search?q=ibu'
curl -fsS https://med-safe-one.vercel.app/api/interactions/check \
  -H 'Content-Type: application/json' \
  -d '{"drugs":["warfarin","ibuprofen"]}'
```

Expect a health status of `ok`, a `results` array with ibuprofen label names,
and a `pairs` array with `verdict`, `verdictText`, and label excerpts. Open
`/medication.html`, run a check, and confirm the browser sends it to
`/api/interactions/check` on the same domain.
