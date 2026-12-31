import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.interactions import router as interactions_router

app = FastAPI(openapi_url=None)
app.include_router(interactions_router)

allowed_origins = ["https://med-safe-one.vercel.app"]
if os.getenv("ALLOW_LOCAL_ORIGINS") == "1":
    allowed_origins.extend(["http://localhost:3000", "http://127.0.0.1:5500"])

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "10000")), workers=1)
