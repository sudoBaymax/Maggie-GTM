"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Loader2, Zap, Database } from "lucide-react";

interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

export default function AgentPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [includeData, setIncludeData] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: Message = { role: "user", content: text, timestamp: new Date() };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, includeData }),
      });
      const data = await res.json();

      const assistantMsg: Message = {
        role: "assistant",
        content: data.error || data.reply || "No response",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Failed to reach the agent", timestamp: new Date() },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="max-w-4xl mx-auto h-[calc(100vh-3rem)] flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 shrink-0">
        <div>
          <h1 className="text-lg font-medium text-gray-900">Maggie Agent</h1>
          <p className="text-xs text-gray-400">
            Ask anything about your outreach, campaigns, or pipeline
          </p>
        </div>
        <button
          onClick={() => setIncludeData(!includeData)}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-[11px] rounded-md transition-colors ${
            includeData
              ? "bg-black text-white"
              : "bg-gray-100 text-gray-500 hover:bg-gray-200"
          }`}
          title={includeData ? "Live data included in every message" : "Click to include live data"}
        >
          <Database className="w-3 h-3" />
          {includeData ? "Live data on" : "Live data off"}
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 mb-4">
        {messages.length === 0 && (
          <div className="text-center py-16">
            <Zap className="w-8 h-8 mx-auto mb-3 text-gray-200" />
            <p className="text-[13px] text-gray-400 mb-3">
              Maggie can see your live Instantly and HubSpot data.
            </p>
            <div className="space-y-1.5 text-xs text-gray-300">
              <p>Try: &ldquo;How are my campaigns performing?&rdquo;</p>
              <p>Try: &ldquo;Which sending accounts have issues?&rdquo;</p>
              <p>Try: &ldquo;Write a cold email for AI infrastructure CTOs&rdquo;</p>
              <p>Try: &ldquo;What should I focus on today?&rdquo;</p>
              <p>Try: &ldquo;Analyze my bounce rate and suggest fixes&rdquo;</p>
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[80%] rounded-md px-4 py-3 ${
                msg.role === "user"
                  ? "bg-black text-white"
                  : "bg-gray-50 border border-gray-100 text-gray-700"
              }`}
            >
              <div className="text-[13px] leading-relaxed whitespace-pre-wrap">
                {msg.content}
              </div>
              <div
                className={`text-[10px] mt-1.5 ${
                  msg.role === "user" ? "text-white/40" : "text-gray-300"
                }`}
              >
                {msg.timestamp.toLocaleTimeString()}
              </div>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-50 border border-gray-100 rounded-md px-4 py-3">
              <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 border border-gray-200 rounded-md bg-white flex items-end gap-2 p-2">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Maggie anything..."
          rows={1}
          className="flex-1 resize-none text-[13px] p-2 focus:outline-none placeholder:text-gray-300 max-h-32"
          style={{ minHeight: "40px" }}
        />
        <button
          onClick={sendMessage}
          disabled={loading || !input.trim()}
          className="p-2 bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-30 transition-colors shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
