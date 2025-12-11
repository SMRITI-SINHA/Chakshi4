import { create } from 'zustand';

export const useChatStore = create((set) => ({
  messages: [],
  currentConversationId: null,
  isLoading: false,
  currentThinkingPhase: null,
  modelUsed: null,
  error: null,

  addMessage: (message) => set((state) => ({
    messages: [...state.messages, message]
  })),

  updateLastMessage: (updates) => set((state) => ({
    messages: state.messages.map((msg, idx) =>
      idx === state.messages.length - 1 ? { ...msg, ...updates } : msg
    )
  })),

  setMessages: (messages) => set({ messages }),

  setLoading: (isLoading) => set({ isLoading }),

  setThinkingPhase: (phase) => set({ currentThinkingPhase: phase }),

  setModelUsed: (model) => set({ modelUsed: model }),

  setError: (error) => set({ error }),

  setConversationId: (id) => set({ currentConversationId: id }),

  clearMessages: () => set({ messages: [], currentConversationId: null }),
}));
