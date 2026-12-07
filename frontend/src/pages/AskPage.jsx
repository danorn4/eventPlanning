import { useState } from "react";
import { askAI } from "../api/client";

const SAMPLE_QUESTIONS = [
  "Which DJs are in Provo?",
  "Which florists are free on 2027-06-12?",
  "What's the cheapest way to cover catering and a photo booth for 100 guests?",
  "Which venues can hold at least 200 guests?",
  "Which events are over budget?",
];

export default function AskPage() {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);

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
    <main className="container ask-container">
      <section className="hero">
        <h1>AI Event Assistant</h1>
        <p>
          Ask anything about Utah vendors, availability, pricing, or event ideas in plain English.
        </p>
      </section>

      <section className="sample-questions">
        <span className="sample-label">Try asking:</span>
        <div className="sample-chips">
          {SAMPLE_QUESTIONS.map((q) => (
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
      </section>

      <section className="chat-box">
        {messages.length === 0 ? (
          <div className="chat-empty">
            Ask a question below or click one of the examples above to get started.
          </div>
        ) : (
          <div className="chat-messages">
            {messages.map((msg, idx) => (
              <div key={idx} className={`chat-msg chat-${msg.role}`}>
                <div className="chat-role">
                  {msg.role === "user" ? "You" : "AI Assistant"}
                </div>
                <div className="chat-text">{msg.text}</div>
              </div>
            ))}

            {loading && (
              <div className="chat-msg chat-assistant">
                <div className="chat-role">AI Assistant</div>
                <div className="chat-text muted-text">Thinking...</div>
              </div>
            )}
          </div>
        )}

        <form className="chat-form" onSubmit={handleSubmit}>
          <input
            type="text"
            placeholder="e.g. Which photographers in Provo cost under $2,000?"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
          />
          <button type="submit" className="btn-primary" disabled={loading || !input.trim()}>
            {loading ? "Asking..." : "Ask"}
          </button>
        </form>
      </section>
    </main>
  );
}