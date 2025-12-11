import { useState, useEffect, useCallback } from 'react';
import { chatAPI, documentAPI } from '../services/api';
import { connectWebSocket, getSocket } from '../services/websocket';
import { useChatStore } from '../store/chatStore';

export function useChat(conversationId = null) {
  const {
    messages,
    isLoading,
    currentThinkingPhase,
    modelUsed,
    error,
    addMessage,
    updateLastMessage,
    setLoading,
    setThinkingPhase,
    setModelUsed,
    setError,
  } = useChatStore();

  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    const ws = connectWebSocket();
    setSocket(ws);

    if (ws) {
      ws.on('connect', () => setIsConnected(true));
      ws.on('disconnect', () => setIsConnected(false));

      ws.on('thinking_phase', (data) => {
        setThinkingPhase(data.phase);
      });

      ws.on('message_chunk', (data) => {
        updateLastMessage({ content: (prev) => (prev.content || '') + data.chunk });
      });

      ws.on('message_complete', (data) => {
        updateLastMessage({
          content: data.content,
          citations: data.citations,
          model: data.model,
          confidence: data.confidence,
          cost: data.cost,
          warnings: data.warnings,
          complete: true,
        });
        setLoading(false);
        setThinkingPhase(null);
        setModelUsed(data.model);
      });

      ws.on('error', (data) => {
        setError(data.message);
        setLoading(false);
      });
    }

    return () => {
      if (ws) {
        ws.off('connect');
        ws.off('disconnect');
        ws.off('thinking_phase');
        ws.off('message_chunk');
        ws.off('message_complete');
        ws.off('error');
      }
    };
  }, []);

  const sendMessage = useCallback(async ({ content, attachments = [] }) => {
    const userMessage = {
      role: 'user',
      content,
      attachments,
      timestamp: new Date().toISOString(),
    };

    addMessage(userMessage);
    setLoading(true);
    setError(null);

    // Add placeholder for AI response
    addMessage({
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      complete: false,
    });

    try {
      if (socket && isConnected) {
        // Send via WebSocket for streaming
        socket.emit('chat_message', {
          conversation_id: conversationId,
          content,
          attachments: attachments.map(a => a.id),
        });
      } else {
        // Fallback to REST API
        const response = await chatAPI.query({
          conversationId,
          content,
          documentIds: attachments.map(a => a.id),
        });

        updateLastMessage({
          content: response.data.response,
          citations: response.data.citations,
          model: response.data.model,
          confidence: response.data.confidence,
          cost: response.data.cost,
          warnings: response.data.warnings,
          complete: true,
        });

        setLoading(false);
        setModelUsed(response.data.model);
      }
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }, [socket, isConnected, conversationId]);

  const uploadDocument = useCallback(async (file) => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await documentAPI.upload(formData);
    return response.data.document;
  }, []);

  return {
    messages,
    isLoading,
    currentThinkingPhase,
    modelUsed,
    error,
    sendMessage,
    uploadDocument,
  };
}
