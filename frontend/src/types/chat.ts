export type DocumentStatus =
  | 'uploading'
  | 'uploaded'
  | 'extracting_text'
  | 'chunking'
  | 'generating_embeddings'
  | 'indexing'
  | 'completed'
  | 'failed';

export interface DocumentItem {
  id: string;
  filename: string;
  status: DocumentStatus;
  error_message?: string | null;
  file_size: number;
  page_count?: number | null;
  created_at: string;
  updated_at: string;
}

export type ModelId = 'nova-micro' | 'nova-lite' | 'nova-pro';

export interface ModelOption {
  id: ModelId;
  label: string;
  description: string;
}

export interface SourceReference {
  document_id: string;
  filename: string;
  page_number: number;
  score?: number | null;
}

export interface Conversation {
  id: string;
  selected_model: ModelId;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: SourceReference[];
  created_at: string;
}

export interface ConversationDetail {
  conversation: Conversation;
  messages: ChatMessage[];
}

export interface ChatAskResponse {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

