"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { MessageSquare, Send, Loader2, X, ChevronDown, Globe, Lock, Plus, Trash2 } from "lucide-react";
import ReactMarkdown from "react-markdown";

interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

interface Chat {
  id: string;
  title: string;
  messages: Message[];
  isPublic: boolean;
  createdAt: string;
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function loadChats(): Chat[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("maggie-chats");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveChats(chats: Chat[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem("maggie-chats", JSON.stringify(chats));
}

export default function MaggieChat() {
  const [open, setOpen] = useState(false);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [includeData, setIncludeData] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  /* eslint-disable react-hooks/set-state-in-effect -- load from localStorage on mount */
  useEffect(() => {
    const loaded = loadChats();
    setChats(loaded);
    if (loaded.length > 0) setActiveChatId(loaded[0].id);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chats, activeChatId]);

  const activeChat = chats.find(c => c.id === activeChatId);

  const updateChats = useCallback((updater: (prev: Chat[]) => Chat[]) => {
    setChats(prev => {
      const next = updater(prev);
      saveChats(next);
      return next;
    });
  }, []);

  const newChat = () => {
    const chat: Chat = {
      id: generateId(),
      title: "New chat",
      messages: [],
      isPublic: false,
      createdAt: new Date().toISOString(),
    };
    updateChats(prev => [chat, ...prev]);
    setActiveChatId(chat.id);
    setShowHistory(false);
  };

  const deleteChat = (id: string) => {
    updateChats(prev => prev.filter(c => c.id !== id));
    if (activeChatId === id) {
      const remaining = chats.filter(c => c.id !== id);
      setActiveChatId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  const togglePublic = (id: string) => {
    updateChats(prev =>
      prev.map(c => c.id === id ? { ...c, isPublic: !c.isPublic } : c)
    );
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading || !activeChatId) return;

    const userMsg: Message = {
      role: "user",
      content: text,
      timestamp: new Date().toISOString(),
    };

    updateChats(prev =>
      prev.map(c => {
        if (c.id !== activeChatId) return c;
        const title = c.messages.length === 0 ? text.slice(0, 40) : c.title;
        return { ...c, title, messages: [...c.messages, userMsg] };
      })
    );

    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, includeData }),
      });

      let reply: string;
      try {
        const text = await res.text();
        const data = JSON.parse(text);
        reply = data.error || data.reply || "No response";
      } catch {
        reply = `Server error (${res.status}). The agent may be timing out. Try a simpler question.`;
      }

      const assistantMsg: Message = {
        role: "assistant",
        content: reply,
        timestamp: new Date().toISOString(),
      };

      updateChats(prev =>
        prev.map(c =>
          c.id === activeChatId
            ? { ...c, messages: [...c.messages, assistantMsg] }
            : c
        )
      );
    } catch {
      updateChats(prev =>
        prev.map(c =>
          c.id === activeChatId
            ? {
                ...c,
                messages: [
                  ...c.messages,
                  { role: "assistant" as const, content: "Failed to reach the agent", timestamp: new Date().toISOString() },
                ],
              }
            : c
        )
      );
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

  if (!open) {
    return (
      <button
        onClick={() => {
          setOpen(true);
          if (chats.length === 0) newChat();
        }}
        className="fixed bottom-6 right-6 w-14 h-14 bg-black text-white rounded-full shadow-lg hover:bg-gray-900 flex items-center justify-center z-50 transition-transform hover:scale-105"
        title="Ask Maggie"
      >
        <MessageSquare className="w-6 h-6" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 w-[420px] h-[600px] bg-white rounded-xl shadow-2xl border border-gray-200 flex flex-col z-50 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-black text-white shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4" />
          <span className="text-sm font-medium">Maggie</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setIncludeData(!includeData)}
            className={`text-[10px] px-2 py-0.5 rounded ${includeData ? "bg-white/20" : "bg-white/5"}`}
            title={includeData ? "Live data included" : "Live data off"}
          >
            {includeData ? "Live" : "Off"}
          </button>
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="p-1.5 hover:bg-white/10 rounded"
            title="Chat history"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showHistory ? "rotate-180" : ""}`} />
          </button>
          <button onClick={newChat} className="p-1.5 hover:bg-white/10 rounded" title="New chat">
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => setOpen(false)} className="p-1.5 hover:bg-white/10 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* History panel */}
      {showHistory && (
        <div className="border-b border-gray-100 max-h-48 overflow-y-auto bg-gray-50 shrink-0">
          {chats.length === 0 ? (
            <p className="text-xs text-gray-400 p-3 text-center">No chats yet</p>
          ) : (
            chats.map(chat => (
              <div
                key={chat.id}
                className={`flex items-center justify-between px-3 py-2 hover:bg-gray-100 cursor-pointer border-b border-gray-50 ${
                  chat.id === activeChatId ? "bg-gray-100" : ""
                }`}
              >
                <button
                  onClick={() => { setActiveChatId(chat.id); setShowHistory(false); }}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="flex items-center gap-1.5">
                    {chat.isPublic ? (
                      <Globe className="w-3 h-3 text-blue-400 shrink-0" />
                    ) : (
                      <Lock className="w-3 h-3 text-gray-300 shrink-0" />
                    )}
                    <span className="text-[12px] text-gray-700 truncate">{chat.title}</span>
                  </div>
                  <span className="text-[10px] text-gray-300">
                    {chat.messages.length} message{chat.messages.length !== 1 ? "s" : ""}
                  </span>
                </button>
                <div className="flex items-center gap-0.5 shrink-0 ml-2">
                  <button
                    onClick={(e) => { e.stopPropagation(); togglePublic(chat.id); }}
                    className="p-1 hover:bg-gray-200 rounded"
                    title={chat.isPublic ? "Make private" : "Make public"}
                  >
                    {chat.isPublic ? <Globe className="w-3 h-3 text-blue-400" /> : <Lock className="w-3 h-3 text-gray-400" />}
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteChat(chat.id); }}
                    className="p-1 hover:bg-red-50 rounded"
                    title="Delete chat"
                  >
                    <Trash2 className="w-3 h-3 text-gray-400 hover:text-red-500" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {!activeChat || activeChat.messages.length === 0 ? (
          <div className="text-center py-8">
            <MessageSquare className="w-6 h-6 mx-auto mb-2 text-gray-200" />
            <p className="text-xs text-gray-400">Ask Maggie anything</p>
            <div className="mt-3 space-y-1">
              {["How are my campaigns doing?", "What should I focus on today?", "Analyze my bounce rate"].map(q => (
                <button
                  key={q}
                  onClick={() => { setInput(q); }}
                  className="block w-full text-[11px] text-gray-400 hover:text-gray-600 hover:bg-gray-50 rounded px-2 py-1 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          activeChat.messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[90%] rounded-lg px-3 py-2 ${
                  msg.role === "user"
                    ? "bg-black text-white text-[13px]"
                    : "bg-gray-50 border border-gray-100 text-[13px] text-gray-700"
                }`}
              >
                {msg.role === "assistant" ? (
                  <div className="prose prose-sm max-w-none prose-headings:text-sm prose-headings:font-medium prose-headings:mt-3 prose-headings:mb-1 prose-p:my-1 prose-ul:my-1 prose-li:my-0 prose-table:text-xs prose-td:py-1 prose-td:px-2 prose-th:py-1 prose-th:px-2">
                    <ReactMarkdown>{msg.content}</ReactMarkdown>
                  </div>
                ) : (
                  <span>{msg.content}</span>
                )}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
              <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-gray-100 p-2 bg-white">
        <div className="flex items-end gap-1.5">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Maggie..."
            rows={1}
            className="flex-1 resize-none text-[13px] px-3 py-2 rounded-md border border-gray-200 focus:outline-none focus:ring-1 focus:ring-black placeholder:text-gray-300 max-h-24"
            style={{ minHeight: "36px" }}
          />
          <button
            onClick={sendMessage}
            disabled={loading || !input.trim()}
            className="p-2 bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-30 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
