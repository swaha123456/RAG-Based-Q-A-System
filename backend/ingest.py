from langchain_community.document_loaders import PyPDFLoader, Docx2txtLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import Chroma
from langchain_openai import OpenAIEmbeddings
from langchain_google_genai import GoogleGenerativeAIEmbeddings
import config
import os

def load_document(file_path: str):
    if file_path.endswith(".pdf"):
        loader = PyPDFLoader(file_path)
    elif file_path.endswith(".docx"):
        loader = Docx2txtLoader(file_path)
    else:
        raise ValueError("Unsupported file type")
    return loader.load()

def get_embeddings(force_gemini=False):
    if not force_gemini and config.OPENAI_API_KEY:
        return OpenAIEmbeddings(api_key=config.OPENAI_API_KEY)
    return GoogleGenerativeAIEmbeddings(
        model="models/gemini-embedding-001", google_api_key=config.GOOGLE_API_KEY
    )

def ingest_file(file_path: str, doc_id: str):
    docs = load_document(file_path)

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=config.CHUNK_SIZE,
        chunk_overlap=config.CHUNK_OVERLAP,
    )
    chunks = splitter.split_documents(docs)
    for chunk in chunks:
        chunk.metadata["doc_id"] = doc_id

    try:
        embeddings = get_embeddings()
        vectordb = Chroma(persist_directory=config.CHROMA_DIR, embedding_function=embeddings)
        vectordb.add_documents(chunks)
    except Exception as openai_err:
        try:
            embeddings = get_embeddings(force_gemini=True)
            vectordb = Chroma(persist_directory=config.CHROMA_DIR, embedding_function=embeddings)
            vectordb.add_documents(chunks)
        except Exception as gemini_err:
            raise RuntimeError(
                f"Embedding failed on both providers: OpenAI error={openai_err}; Gemini error={gemini_err}"
            )

    vectordb.persist()
    return len(chunks)