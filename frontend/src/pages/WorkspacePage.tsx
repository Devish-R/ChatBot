import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Moon, Sparkles, Sun, User as UserIcon } from 'lucide-react';
import { ChatWorkspace } from '../components/chat/ChatWorkspace';
import { DocumentSidebar } from '../components/chat/DocumentSidebar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { ApiError } from '../services/api';
import { chatService } from '../services/chatService';
import type {
  ChatMessage,
  Conversation,
  DocumentItem,
  ModelId,
  ModelOption,
} from '../types/chat';

const PROCESSING_STATES = new Set([
  'uploading',
  'uploaded',
  'extracting_text',
  'chunking',
  'generating_embeddings',
  'indexing',
]);

const DEFAULT_MODELS: ModelOption[] = [
  { id: 'nova-micro', label: 'Amazon Nova Micro', description: 'Fast text responses' },
  { id: 'nova-lite', label: 'Amazon Nova Lite', description: 'Balanced reasoning' },
  { id: 'nova-pro', label: 'Amazon Nova Pro', description: 'Highest accuracy' },
];

export function WorkspacePage() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [models, setModels] = useState<ModelOption[]>(DEFAULT_MODELS);
  const [selectedModel, setSelectedModel] = useState<ModelId>('nova-lite');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isCreatingConversation, setIsCreatingConversation] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const loadInitialWorkspace = useCallback(async () => {
    try {
      const [docs, modelList, convList] = await Promise.all([
        chatService.listDocuments(),
        chatService.listModels().catch(() => DEFAULT_MODELS),
        chatService.listConversations(),
      ]);
      setDocuments(docs);
      if (modelList.length > 0) setModels(modelList);
      setConversations(convList);
      if (convList.length > 0) {
        const first = convList[0];
        setActiveConversation(first);
        setSelectedModel(first.selected_model);
        const detail = await chatService.getConversation(first.id);
        setMessages(detail.messages);
      }
    } catch {
      // Errors (including 401) are handled by apiRequest / AuthContext.
    }
  }, []);

  useEffect(() => {
    void loadInitialWorkspace();
  }, [loadInitialWorkspace]);

  // Poll document statuses while any document is still processing
  useEffect(() => {
    const hasProcessing = documents.some((doc) => PROCESSING_STATES.has(doc.status));
    if (!hasProcessing) return;

    const timer = window.setInterval(async () => {
      try {
        const updated = await chatService.listDocuments();
        setDocuments(updated);
      } catch {
        // Ignore transient polling errors.
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [documents]);

  async function handleUploadFiles(files: File[]) {
    setIsUploading(true);
    setUploadProgress(0);
    setUploadError(null);
    try {
      const uploaded = await chatService.uploadDocuments(files, setUploadProgress);
      setDocuments((prev) => [...uploaded, ...prev]);
    } catch (err) {
      setUploadError(
        err instanceof ApiError ? err.message : 'Failed to upload PDF documents.',
      );
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  }

  async function handleDeleteDocument(documentId: string) {
    try {
      await chatService.deleteDocument(documentId);
      setDocuments((prev) => prev.filter((doc) => doc.id !== documentId));
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Failed to delete document.');
    }
  }

  async function handleCreateConversation() {
    setIsCreatingConversation(true);
    setChatError(null);
    try {
      const created = await chatService.createConversation(selectedModel);
      setConversations((prev) => [created, ...prev]);
      setActiveConversation(created);
      setMessages([]);
    } catch (err) {
      setChatError(
        err instanceof ApiError ? err.message : 'Unable to start conversation.',
      );
    } finally {
      setIsCreatingConversation(false);
    }
  }

  async function handleSelectConversation(conversationId: string) {
    setIsLoadingHistory(true);
    setChatError(null);
    try {
      const detail = await chatService.getConversation(conversationId);
      setActiveConversation(detail.conversation);
      setSelectedModel(detail.conversation.selected_model);
      setMessages(detail.messages);
    } catch (err) {
      setChatError(
        err instanceof ApiError ? err.message : 'Failed to load conversation.',
      );
    } finally {
      setIsLoadingHistory(false);
    }
  }

  async function handleDeleteConversation(conversationId: string) {
    try {
      await chatService.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversation?.id === conversationId) {
        setActiveConversation(null);
        setMessages([]);
      }
    } catch (err) {
      setChatError(
        err instanceof ApiError ? err.message : 'Failed to delete conversation.',
      );
    }
  }

  async function handleSendMessage(question: string) {
    if (!activeConversation) return;
    setIsSending(true);
    setChatError(null);
    try {
      const result = await chatService.askQuestion(activeConversation.id, question);
      setMessages((prev) => [...prev, result.user_message, result.assistant_message]);
      if (activeConversation.title === 'New Conversation') {
        const newTitle = question.slice(0, 80);
        setActiveConversation({ ...activeConversation, title: newTitle });
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConversation.id ? { ...c, title: newTitle } : c)),
        );
      }
    } catch (err) {
      setChatError(
        err instanceof ApiError ? err.message : 'Failed to generate a response.',
      );
    } finally {
      setIsSending(false);
    }
  }

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  }

  const hasCompletedDocuments = documents.some((doc) => doc.status === 'completed');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top User Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/90">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-glow">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                DocuMind AI
              </span>
              <span className="ml-2 hidden rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300 sm:inline-block">
                RAG Agent
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              to="/profile"
              className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-left transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-semibold text-white">
                {user?.full_name?.charAt(0).toUpperCase() ?? <UserIcon className="h-3.5 w-3.5" />}
              </div>
              <div className="hidden sm:block">
                <p className="text-xs font-semibold leading-tight text-slate-900 dark:text-white">
                  {user?.full_name}
                </p>
                <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                  {user?.email}
                </p>
              </div>
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Button
              variant="secondary"
              onClick={handleLogout}
              isLoading={isLoggingOut}
              loadingText="Signing out..."
              className="h-9 px-3 text-xs"
            >
              <span className="inline-flex items-center gap-1.5">
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="grid grid-cols-1 lg:grid-cols-[340px_1fr]">
        <DocumentSidebar
          documents={documents}
          models={models}
          selectedModel={selectedModel}
          onSelectModel={setSelectedModel}
          conversations={conversations}
          activeConversationId={activeConversation?.id ?? null}
          onSelectConversation={handleSelectConversation}
          onCreateConversation={handleCreateConversation}
          onDeleteConversation={handleDeleteConversation}
          onUploadFiles={handleUploadFiles}
          onDeleteDocument={handleDeleteDocument}
          uploadProgress={uploadProgress}
          isUploading={isUploading}
          isCreatingConversation={isCreatingConversation}
          uploadError={uploadError}
          onClearUploadError={() => setUploadError(null)}
        />

        <ChatWorkspace
          hasCompletedDocuments={hasCompletedDocuments}
          activeConversation={activeConversation}
          messages={messages}
          models={models}
          isSending={isSending}
          isLoadingHistory={isLoadingHistory}
          chatError={chatError}
          onSendMessage={handleSendMessage}
        />
      </main>
    </div>
  );
}

