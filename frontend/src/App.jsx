import { useEffect, useRef, useState } from "react";
import axios from "axios";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "./App.css";

const API_BASE = "http://localhost:8000";

const SUGGESTED_QUESTIONS = [
  "Summarize this document",
  "What are the key points?",
  "Any important dates or numbers?",
];

function DocIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
      <path
        d="M6 3h9l3 3v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"
        stroke="#e8602c"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M9 12h6M9 15.5h6M9 8.5h3"
        stroke="#e8602c"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
      <path d="M5 12h13M13 6l6 6-6 6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function App() {
  const [documents, setDocuments] = useState([]); // [{doc_id, filename, chunks_indexed, created_at}]
  const [activeDocId, setActiveDocId] = useState(null);
  const [docName, setDocName] = useState("");

  const [docStatus, setDocStatus] = useState("idle"); // idle | uploading | ready | error
  const [uploadError, setUploadError] = useState("");
  const [dragActive, setDragActive] = useState(false);

  const [messagesByDoc, setMessagesByDoc] = useState({}); // doc_id -> [{role, text, sources?}]
  const [input, setInput] = useState("");
  const [asking, setAsking] = useState(false);

  const fileInputRef = useRef(null);
  const messages = messagesByDoc[activeDocId] || [];

  useEffect(() => {
    axios
      .get(`${API_BASE}/documents`)
      .then((res) => {
        setDocuments(res.data);
        if (res.data.length > 0) {
          setActiveDocId(res.data[0].doc_id);
          setDocName(res.data[0].filename);
          setDocStatus("ready");
        }
      })
      .catch(() => {});
  }, []);

  const uploadFile = async (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && !file.name.toLowerCase().endsWith(".docx")) {
      setDocStatus("error");
      setDocName(file.name);
      setUploadError("Only PDF and DOCX files are supported.");
      return;
    }

    setDocStatus("uploading");
    setDocName(file.name);
    setUploadError("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await axios.post(`${API_BASE}/upload`, formData);
      const { doc_id, filename, chunks_indexed } = res.data;
      setDocuments((prev) => [
        { doc_id, filename, chunks_indexed, created_at: new Date().toISOString() },
        ...prev,
      ]);
      setActiveDocId(doc_id);
      setDocName(filename);
      setMessagesByDoc((prev) => ({ ...prev, [doc_id]: [] }));
      setDocStatus("ready");
    } catch (err) {
      setDocStatus("error");
      setUploadError(err.message);
    }
  };

  const handleBrowseChange = (e) => {
    uploadFile(e.target.files[0]);
    e.target.value = "";
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    uploadFile(e.dataTransfer.files[0]);
  };

  const startNewUpload = () => {
    setDocStatus("idle");
    setDocName("");
    setUploadError("");
  };

  const selectDocument = (doc) => {
    setActiveDocId(doc.doc_id);
    setDocName(doc.filename);
    setUploadError("");
    setDocStatus("ready");
    setMessagesByDoc((prev) => (prev[doc.doc_id] ? prev : { ...prev, [doc.doc_id]: [] }));
  };

  const sendMessage = async (question) => {
    if (!question.trim() || asking || !activeDocId) return;
    const docId = activeDocId;
    setMessagesByDoc((prev) => ({
      ...prev,
      [docId]: [...(prev[docId] || []), { role: "user", text: question }],
    }));
    setInput("");
    setAsking(true);
    try {
      const res = await axios.post(`${API_BASE}/ask`, { query: question, doc_id: docId });
      setMessagesByDoc((prev) => ({
        ...prev,
        [docId]: [
          ...(prev[docId] || []),
          { role: "assistant", text: res.data.answer, sources: res.data.sources },
        ],
      }));
    } catch (err) {
      setMessagesByDoc((prev) => ({
        ...prev,
        [docId]: [...(prev[docId] || []), { role: "assistant", text: "Error: " + err.message }],
      }));
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="app-container">
      {documents.length > 0 && (
        <div className="sidebar">
          <p className="sidebar-title">Conversations</p>
          <button type="button" className="new-doc-btn" onClick={startNewUpload}>
            + New document
          </button>
          <div className="sidebar-list">
            {documents.map((doc) => (
              <button
                key={doc.doc_id}
                type="button"
                className={`sidebar-item${doc.doc_id === activeDocId ? " active" : ""}`}
                onClick={() => selectDocument(doc)}
              >
                <span className="sidebar-item-name">{doc.filename}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="main-panel">
        <div className="app-shell">
          <h1 className="app-title">Document Q&A</h1>

          {(docStatus === "idle" || docStatus === "error") && (
            <div
              className={`dropzone${dragActive ? " drag-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="dropzone-icon">
                <DocIcon />
              </div>
              <p className="dropzone-title">Drop a PDF or DOCX here</p>
              <p className="dropzone-subtitle">
                {docStatus === "error"
                  ? `${uploadError} (${docName})`
                  : "I'll read it and answer anything you ask about it"}
              </p>
              <button
                type="button"
                className="browse-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                Browse files
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx"
                className="file-input"
                onChange={handleBrowseChange}
              />
            </div>
          )}

          {docStatus === "uploading" && (
            <div className="upload-card">
              <p className="upload-card-filename">{docName}</p>
              <div className="upload-card-status">
                <span className="spinner" />
                Chunking text...
              </div>
            </div>
          )}

          {docStatus === "ready" && (
            <>
              <div className="doc-ready-bar">
                <span>
                  Document ready: <span className="doc-ready-name">{docName}</span>
                </span>
                <button type="button" className="change-doc-btn" onClick={startNewUpload}>
                  Change document
                </button>
              </div>

              {messages.length === 0 && (
                <div>
                  <p className="suggestions-label">Your document is ready. Try asking:</p>
                  <div className="suggestions-row">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="chip-btn"
                        onClick={() => sendMessage(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="chat-panel">
                {messages.map((m, i) => (
                  <div key={i} className={`msg-row ${m.role}`}>
                    <div className={`msg-bubble ${m.role}`}>
                      {m.role === "assistant" ? (
                        <div className="md">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {m.text}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        m.text
                      )}
                      {m.sources && m.sources.length > 0 && (
                        <div className="msg-sources">Sources: {m.sources.join(", ")}</div>
                      )}
                    </div>
                  </div>
                ))}
                {asking && (
                  <div className="thinking-row">
                    <div className="thinking-bubble">
                      <span className="spinner" />
                      Thinking...
                    </div>
                  </div>
                )}
              </div>

              <div className="composer">
                <input
                  className="composer-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && sendMessage(input)}
                  placeholder="Ask something about your document..."
                />
                <button
                  type="button"
                  className="send-btn"
                  disabled={!input.trim() || asking}
                  onClick={() => sendMessage(input)}
                >
                  <SendIcon />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
