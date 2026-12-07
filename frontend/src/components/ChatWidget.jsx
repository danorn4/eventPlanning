import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { askAI } from "../api/client";

const QUICK_PROMPTS = [
  "Which DJs are in Provo?",
  "Which florists are free on 2027-06-12?",
  "Cheapest catering + photo booth for 100 guests?",
];

export default function ChatWidget() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);

  // Hide the floating widget when already on the full AI Assistant page
  if (location.pathname === "/ask") {
    return null;
  }

  async function sendQuestion(text) {
    const question = text.trim();
    if (!question || loading) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: question }]);
    setLoading(true);

    try {
      const res = await askAI(question);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: res.answer },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Sorry, I couldn't reach the assistant right now. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendQuestion(input);
  }

  return (
    <>
      {open && (
        <section className="chat-overlay" aria-label="AI Event Assistant">
          <div className="chat-overlay-header">
            <span className="chat-overlay-title">AI Event Assistant</span>
            <div className="chat-overlay-actions">
              <Link
                to="/ask"
                className="chat-overlay-link"
                onClick={() => setOpen(false)}
              >
                Full view ↗
              </Link>
              <button
                type="button"
                className="chat-overlay-close"
                aria-label="Close chat"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          <div className="chat-overlay-body">
            {messages.length === 0 ? (
              <div className="chat-overlay-empty">
                <p>Ask me about Utah vendors, pricing, or open dates.</p>
                <div className="chat-overlay-chips">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="chip-btn"
                      disabled={loading}
                      onClick={() => sendQuestion(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="chat-overlay-messages">
                {messages.map((msg, idx) => (
                  <div key={idx} className={`chat-msg chat-${msg.role}`}>
                    <div className="chat-text">{msg.text}</div>
                  </div>
                ))}
                {loading && (
                  <div className="chat-msg chat-assistant">
                    <div className="chat-text muted-text">Thinking...</div>
                  </div>
                )}
              </div>
            )}
          </div>

          <form className="chat-overlay-form" onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder="Ask about vendors or dates..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !input.trim()}
            >
              Send
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="chat-fab"
        aria-label={open ? "Close chat" : "Open chat"}
        onClick={() => setOpen((prev) => !prev)}
      >
        {open ? "×" : "Chat"}
      </button>
    </>
  );
}