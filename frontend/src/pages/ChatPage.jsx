import React, { useState, useRef, useEffect } from 'react';
import { Send, Paperclip, Sparkles, Bot, User, Copy, LogOut } from 'lucide-react';
import { useChat } from '../hooks/useChat';
import { useAuthStore } from '../store/authStore';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';

export default function ChatPage() {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const navigate = useNavigate();

  const { messages, isLoading, currentThinkingPhase, modelUsed, sendMessage, uploadDocument } = useChat();
  const { user, logout } = useAuthStore();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() && attachments.length === 0) return;

    await sendMessage({
      content: input,
      attachments: attachments,
    });

    setInput('');
    setAttachments([]);
  };

  const handleFileSelect = async (e) => {
    const files = Array.from(e.target.files);
    const uploaded = await Promise.all(files.map((file) => uploadDocument(file)));
    setAttachments([...attachments, ...uploaded]);
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex flex-col h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 shadow-sm">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-lg flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Chakshi Legal AI</h1>
              <p className="text-sm text-slate-500">Multi-layer legal reasoning</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {modelUsed && (
              <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-medium">
                Using: {modelUsed}
              </span>
            )}
            <button
              onClick={() => navigate('/admin')}
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Admin
            </button>
            <button
              onClick={() => navigate('/test')}
              className="text-sm text-slate-600 hover:text-slate-900"
            >
              Testing
            </button>
            <button
              onClick={logout}
              className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="max-w-4xl mx-auto space-y-6">
          {messages.length === 0 ? (
            <WelcomeScreen />
          ) : (
            messages.map((message, idx) => <MessageBubble key={idx} message={message} />)
          )}

          {isLoading && <ThinkingIndicator phase={currentThinkingPhase} />}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Area */}
      <div className="bg-white border-t border-slate-200 px-4 py-4">
        <div className="max-w-4xl mx-auto">
          {attachments.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {attachments.map((file, idx) => (
                <div
                  key={idx}
                  className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-center gap-2"
                >
                  <Paperclip className="w-4 h-4 text-blue-600" />
                  <span className="text-sm text-blue-900">{file.title}</span>
                  <button
                    onClick={() => setAttachments(attachments.filter((_, i) => i !== idx))}
                    className="text-blue-600 hover:text-blue-800"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3 items-end">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.doc,.txt"
              onChange={handleFileSelect}
              className="hidden"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              className="p-3 rounded-lg bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              <Paperclip className="w-5 h-5 text-slate-600" />
            </button>

            <div className="flex-1 relative">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Ask a legal question or request document drafting..."
                className="w-full px-4 py-3 border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                rows={3}
                disabled={isLoading}
              />
            </div>

            <button
              onClick={handleSend}
              disabled={isLoading || (!input.trim() && attachments.length === 0)}
              className="p-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 transition-colors"
            >
              <Send className="w-5 h-5 text-white" />
            </button>
          </div>

          <div className="mt-2 text-xs text-slate-500 text-center">
            Estimated cost: ₹0.40 per query • Smart model selection
          </div>
        </div>
      </div>
    </div>
  );
}

function WelcomeScreen() {
  return (
    <div className="text-center py-12">
      <div className="w-16 h-16 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
        <Sparkles className="w-8 h-8 text-white" />
      </div>
      <h2 className="text-2xl font-bold text-slate-900 mb-2">Welcome to Chakshi Legal AI</h2>
      <p className="text-slate-600 mb-8">Multi-layer reasoning with lawyer-grade accuracy</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl mx-auto">
        {[
          'Summarize key obligations in this contract',
          'Draft a petition under Section 138 NI Act',
          'What is the ratio decidendi in Shreya Singhal case?',
          'Compare IBC provisions before/after 2020',
        ].map((example, idx) => (
          <div
            key={idx}
            className="text-left p-4 bg-white border border-slate-200 rounded-lg hover:border-blue-300 transition-all"
          >
            <p className="text-sm text-slate-700">{example}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function MessageBubble({ message }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex gap-4 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div
        className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
          isUser
            ? 'bg-gradient-to-br from-purple-500 to-pink-500'
            : 'bg-gradient-to-br from-blue-600 to-indigo-600'
        }`}
      >
        {isUser ? <User className="w-5 h-5 text-white" /> : <Bot className="w-5 h-5 text-white" />}
      </div>

      <div className="flex-1 max-w-3xl">
        <div
          className={`rounded-2xl px-5 py-4 ${
            isUser
              ? 'bg-gradient-to-br from-purple-500 to-pink-500 text-white'
              : 'bg-white border border-slate-200 shadow-sm'
          }`}
        >
          {!isUser && message.model && (
            <div className="text-xs text-slate-500 mb-2">Model: {message.model}</div>
          )}

          <div className="prose prose-sm max-w-none">
            {isUser ? (
              <p className="whitespace-pre-wrap">{message.content}</p>
            ) : (
              <ReactMarkdown>{message.content}</ReactMarkdown>
            )}
          </div>

          {message.cost && (
            <div className="mt-2 text-xs text-slate-400">Cost: ₹{message.cost.toFixed(2)}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function ThinkingIndicator({ phase }) {
  return (
    <div className="flex gap-4">
      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center">
        <Bot className="w-5 h-5 text-white animate-pulse" />
      </div>
      <div className="bg-white border border-slate-200 rounded-2xl px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-blue-600 border-t-transparent"></div>
          <span className="text-sm text-slate-700">
            {phase === 'searching' && 'Searching knowledge base...'}
            {phase === 'reasoning' && 'Generating answer...'}
            {phase === 'verifying' && 'Verifying with Layer 2...'}
            {!phase && 'Processing...'}
          </span>
        </div>
      </div>
    </div>
  );
}
