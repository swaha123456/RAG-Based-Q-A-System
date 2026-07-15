from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import shutil, os, uuid

from ingest import ingest_file
from rag_chain import ask_question
from documents import add_document, list_documents

app = FastAPI(title="RAG Document Q&A")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # your React dev server
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

class Question(BaseModel):
    query: str
    doc_id: str

@app.post("/upload")
async def upload_document(file: UploadFile = File(...)):
    if not file.filename.endswith((".pdf", ".docx")):
        raise HTTPException(400, "Only PDF and DOCX supported")

    file_path = os.path.join(UPLOAD_DIR, file.filename)
    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    doc_id = str(uuid.uuid4())
    try:
        num_chunks = ingest_file(file_path, doc_id)
    except Exception as e:
        raise HTTPException(500, str(e))

    add_document(doc_id, file.filename, num_chunks)
    return {"doc_id": doc_id, "filename": file.filename, "chunks_indexed": num_chunks}

@app.get("/documents")
async def get_documents():
    return list_documents()

@app.post("/ask")
async def ask(question: Question):
    try:
        result = ask_question(question.query, question.doc_id)
        return result
    except Exception as e:
        raise HTTPException(500, str(e))

@app.get("/health")
async def health():
    return {"status": "ok"}