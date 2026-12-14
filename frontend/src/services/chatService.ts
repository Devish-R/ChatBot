import type {
  ChatAskResponse,
  Conversation,
  ConversationDetail,
  DocumentItem,
  ModelId,
  ModelOption,
} from '../types/chat';
import { apiRequest, uploadWithProgress } from './api';

export const chatService = {
  async uploadDocuments(
    files: File[],
    onProgress?: (percent: number) => void,
  ): Promise<DocumentItem[]> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    const response = await uploadWithProgress<{ documents: DocumentItem[] }>(
      '/api/documents/upload',
      formData,
      onProgress,
    );
    return response.documents;
  },

  async listDocuments(): Promise<DocumentItem[]> {
    const response = await apiRequest<{ documents: DocumentItem[] }>('/api/documents', {
      method: 'GET',
      auth: true,
    });
    return response.documents;
  },

  deleteDocument(documentId: string): Promise<{ message: string }> {
    return apiRequest<{ message: string }>(`/api/documents/${documentId}`, {
      method: 'DELETE',
      auth: true,
    });
  },

  listModels(): Promise<ModelOption[]> {
    return apiRequest<ModelOption[]>('/api/conversations/models', {
      method: 'GET',
      auth: true,
    });
  },

  listConversations(): Promise<Conversation[]> {
    return apiRequest<Conversation[]>('/api/conversations', {
      method: 'GET',
      auth: true,
    });
  },

  createConversation(selectedModel: ModelId, title?: string): Promise<Conversation> {
    return apiRequest<Conversation>('/api/conversations', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ selected_model: selectedModel, title }),
    });
  },

  getConversation(conversationId: string): Promise<ConversationDetail> {
    return apiRequest<ConversationDetail>(`/api/conversations/${conversationId}`, {
      method: 'GET',
      auth: true,
    });
  },

  askQuestion(conversationId: string, question: string): Promise<ChatAskResponse> {
    return apiRequest<ChatAskResponse>(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ question }),
    });
  },

  deleteConversation(conversationId: string): Promise<{ message: string }> {
    return apiRequest<{ message: string }>(`/api/conversations/${conversationId}`, {
      method: 'DELETE',
      auth: true,
    });
  },
};

