from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from routers.upload import router as upload_router
from routers.analyze import router as analyze_router
from routers.query import router as query_router
from routers.report import router as report_router
from routers.export import router as export_router

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://analystai.kaustubhs.tech","http://localhost:5173","http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(upload_router)
app.include_router(analyze_router)
app.include_router(query_router)
app.include_router(report_router)
app.include_router(export_router)


@app.get("/health", tags=["health"])
async def health(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok"}


@app.get("/")
def home():
    return {"message": "Backend working 🚀"}
