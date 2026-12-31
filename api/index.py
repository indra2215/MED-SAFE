from fastapi import FastAPI, Request

from main import app as backend_app

app = FastAPI(openapi_url=None)
app.mount("/api", backend_app)

ENTRY_PATHS = {"/api", "/api/index", "/api/index.py"}
REWRITTEN_PATHS = {
    "health": "/api/health",
    "search": "/api/drugs/search",
    "check": "/api/interactions/check",
}


@app.middleware("http")
async def restore_rewritten_path(request: Request, call_next):
    # Some gateways expose the rewrite destination rather than the public URL.
    # Accept only our three explicit route keys when receiving the entry path.
    if request.scope["path"] in ENTRY_PATHS:
        keys = request.query_params.getlist("__medsafe_route")
        path = REWRITTEN_PATHS.get(keys[0]) if len(keys) == 1 else None
        if path:
            request.scope["path"] = path
            request.scope["raw_path"] = path.encode("ascii")
    return await call_next(request)
