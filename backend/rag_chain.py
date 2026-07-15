from langchain_community.vectorstores import Chroma
from langchain_openai import ChatOpenAI, OpenAIEmbeddings
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
import config

PRIMARY_K = 4
CROSS_DOC_K = 2
GLOBAL_K = 6


def get_llm(force_gemini=False):
    if not force_gemini and config.OPENAI_API_KEY:
        return ChatOpenAI(model="gpt-4o-mini", api_key=config.OPENAI_API_KEY, temperature=0)
    return ChatGoogleGenerativeAI(model="gemini-flash-latest", google_api_key=config.GOOGLE_API_KEY)


def get_embeddings(force_gemini=False):
    if not force_gemini and config.OPENAI_API_KEY:
        return OpenAIEmbeddings(api_key=config.OPENAI_API_KEY)
    return GoogleGenerativeAIEmbeddings(
        model="models/gemini-embedding-001", google_api_key=config.GOOGLE_API_KEY
    )


def _retrieve(vectordb, question, doc_id):
    primary = vectordb.similarity_search(question, k=PRIMARY_K, filter={"doc_id": doc_id})

    # Only pull in another document's chunks if they're competitive enough to
    # rank among the globally best matches for this question - no hardcoded
    # score threshold, since relevance scores aren't comparable across embedding providers.
    global_top = vectordb.similarity_search(question, k=GLOBAL_K)
    primary_content = {d.page_content for d in primary}
    cross = []
    for d in global_top:
        if d.metadata.get("doc_id") == doc_id or d.page_content in primary_content:
            continue
        cross.append(d)
        if len(cross) >= CROSS_DOC_K:
            break

    return primary, cross


def _build_prompt(question, primary, cross):
    primary_text = "\n\n".join(d.page_content for d in primary) or "(no content found)"
    parts = [
        "You are answering a question about the CURRENT document below.",
        f"=== Current document ===\n{primary_text}",
    ]

    if cross:
        cross_text = "\n\n".join(
            f"[from {d.metadata.get('source', 'another document')}]\n{d.page_content}"
            for d in cross
        )
        parts.append(
            "Excerpts from a DIFFERENT, previously uploaded document also seem related:\n"
            f"=== Related excerpts from another document ===\n{cross_text}\n"
            "Only use these if they are genuinely relevant to the question. If relevant, "
            "combine them with the current document in your answer and clearly note which "
            "document each part comes from. If not relevant, ignore them and answer using "
            "only the current document."
        )

    parts.append(f"Question: {question}\nIf the answer isn't in the provided text, say you don't know.")
    return "\n\n".join(parts)


def _extract_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                parts.append(block.get("text", ""))
        return "".join(parts)
    return str(content)


def _answer(question, doc_id, force_gemini=False):
    embeddings = get_embeddings(force_gemini)
    vectordb = Chroma(persist_directory=config.CHROMA_DIR, embedding_function=embeddings)

    primary, cross = _retrieve(vectordb, question, doc_id)
    prompt = _build_prompt(question, primary, cross)

    llm = get_llm(force_gemini)
    response = llm.invoke(prompt)
    answer = _extract_text(response.content)

    # sources reflects the current document; if the model pulled in cross-document
    # context, the prompt requires it to name that document in the prose itself.
    sources = sorted({d.metadata.get("source", "unknown") for d in primary})
    return {"answer": answer, "sources": sources}


def ask_question(question: str, doc_id: str):
    try:
        return _answer(question, doc_id)
    except Exception as openai_err:
        try:
            return _answer(question, doc_id, force_gemini=True)
        except Exception as gemini_err:
            raise RuntimeError(
                f"QA failed on both providers: OpenAI error={openai_err}; Gemini error={gemini_err}"
            )
