import { useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Cpu,
  FileText,
  Loader2,
  MessageSquarePlus,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import type {
  Conversation,
  DocumentItem,
  DocumentStatus,
  ModelId,
  ModelOption,
} from '../../types/chat';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

interface DocumentSidebarProps {
  documents: DocumentItem[];
  models: ModelOption[];
  selectedModel: ModelId;
  onSelectModel: (model: ModelId) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (conversationId: string) => void;
  onCreateConversation: () => void;
  onDeleteConversation: (conversationId: string) => void;
  onUploadFiles: (files: File[]) => Promise<void>;
  onDeleteDocument: (documentId: string) => Promise<void>;
  uploadProgress: number | null;
  isUploading: boolean;
  isCreatingConversation: boolean;
  uploadError: string | null;
  onClearUploadError: () => void;
}

const MAX_PDF_BYTES = 25 * 1024 * 1024;

const STATUS_DISPLAY: Record<
  DocumentStatus,
  { label: string; badgeClass: string; spinning?: boolean }
> = {
  uploading: {
    label: 'Uploading',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30',
    spinning: true,
  },
  uploaded: {
    label: 'Uploaded',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30',
    spinning: true,
  },
  extracting_text: {
    label: 'Extracting text',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/30',
    spinning: true,
  },
  chunking: {
    label: 'Chunking',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/30',
    spinning: true,
  },
  generating_embeddings: {
    label: 'Generating embeddings',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/30',
    spinning: true,
  },
  indexing: {
    label: 'Indexing',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    spinning: true,
  },
  completed: {
    label: 'Completed',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  failed: {
    label: 'Failed',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30',
  },
};

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentSidebar({
  documents,
  models,
  selectedModel,
  onSelectModel,
  conversations,
  activeConversationId,
  onSelectConversation,
  onCreateConversation,
  onDeleteConversation,
  onUploadFiles,
  onDeleteDocument,
  uploadProgress,
  isUploading,
  isCreatingConversation,
  uploadError,
  onClearUploadError,
}: DocumentSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  const hasCompletedDoc = documents.some((doc) => doc.status === 'completed');

  function validateAndUpload(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setLocalError(null);
    onClearUploadError();

    const files = Array.from(fileList);
    for (const file of files) {
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        setLocalError(`Unsupported file "${file.name}". Only PDF files are allowed.`);
        return;
      }
      if (file.size === 0) {
        setLocalError(`File "${file.name}" is empty.`);
        return;
      }
      if (file.size > MAX_PDF_BYTES) {
        setLocalError(`File "${file.name}" exceeds the 25 MB limit.`);
        return;
      }
    }

    void onUploadFiles(files);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    validateAndUpload(event.dataTransfer.files);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    validateAndUpload(event.target.files);
    event.target.value = '';
  }

  async function handleDeleteDoc(documentId: string) {
    setDeletingDocId(documentId);
    try {
      await onDeleteDocument(documentId);
    } finally {
      setDeletingDocId(null);
    }
  }

  const displayError = localError ?? uploadError;

  return (
    <aside className="flex flex-col gap-5 border-b border-slate-200/80 bg-white/90 p-4 dark:border-slate-800/80 dark:bg-slate-900/70 lg:h-[calc(100vh-4rem)] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-5">
      {/* PDF Upload Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Knowledge Base (PDF)
          </h2>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {documents.length} {documents.length === 1 ? 'file' : 'files'}
          </span>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border border-dashed p-4 text-center transition-colors ${
            isDragging
              ? 'border-brand-500 bg-brand-50/70 dark:border-brand-400 dark:bg-brand-500/10'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-slate-600'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            aria-label="Upload PDF files"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400">
            <UploadCloud className="h-5 w-5" />
          </div>
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
            Drag &amp; drop PDFs here
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Private S3 storage &middot; Max 25 MB per PDF
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="mt-3 h-9 px-3 text-xs"
          >
            Select PDF files
          </Button>
        </div>

        {isUploading && uploadProgress !== null && (
          <div className="space-y-1.5 rounded-xl border border-brand-200 bg-brand-50/60 p-3 dark:border-brand-500/30 dark:bg-brand-950/30">
            <div className="flex items-center justify-between text-xs font-medium text-brand-800 dark:text-brand-200">
              <span>Uploading PDF(s)...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-brand-200/70 dark:bg-brand-900">
              <div
                className="h-full rounded-full bg-brand-600 transition-all duration-150 dark:bg-brand-400"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {displayError && <Alert variant="error">{displayError}</Alert>}

        {/* Uploaded Documents List */}
        {documents.length > 0 && (
          <ul className="space-y-2" aria-label="Uploaded documents">
            {documents.map((doc) => {
              const statusMeta = STATUS_DISPLAY[doc.status] ?? STATUS_DISPLAY.uploaded;
              return (
                <li
                  key={doc.id}
                  className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100" title={doc.filename}>
                          {doc.filename}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {formatFileSize(doc.file_size)}
                          {doc.page_count ? ` · ${doc.page_count} pg` : ''}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteDoc(doc.id)}
                      disabled={deletingDocId === doc.id}
                      aria-label={`Delete ${doc.filename}`}
                      className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      {deletingDocId === doc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.spinning && (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      )}
                      {doc.status === 'completed' && (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      )}
                      {doc.status === 'failed' && (
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>

                  {doc.status === 'failed' && doc.error_message && (
                    <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                      {doc.error_message}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Model Selection & New Conversation */}
      <section className="space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800/80">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Cpu className="h-3.5 w-3.5" />
          <span>Bedrock Model</span>
        </div>

        <div className="space-y-2">
          <label htmlFor="nova-model-select" className="sr-only">
            Select Amazon Nova model
          </label>
          <select
            id="nova-model-select"
            value={selectedModel}
            onChange={(e) => onSelectModel(e.target.value as ModelId)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          <Button
            type="button"
            fullWidth
            onClick={onCreateConversation}
            disabled={!hasCompletedDoc || isCreatingConversation}
            isLoading={isCreatingConversation}
            loadingText="Starting..."
            className="h-10 text-xs"
          >
            <span className="inline-flex items-center gap-1.5">
              <MessageSquarePlus className="h-4 w-4" />
              <span>New Conversation</span>
            </span>
          </Button>

          {!hasCompletedDoc && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Upload and process at least one PDF to start chatting.
            </p>
          )}
        </div>
      </section>

      {/* Conversations History */}
      {conversations.length > 0 && (
        <section className="space-y-2 border-t border-slate-200/80 pt-4 dark:border-slate-800/80">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Conversations
          </h2>
          <ul className="space-y-1.5">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const modelLabel =
                models.find((m) => m.id === conv.selected_model)?.label ?? conv.selected_model;

              return (
                <li
                  key={conv.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                    isActive
                      ? 'border-brand-300 bg-brand-50/80 text-brand-900 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-100'
                      : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate font-medium">{conv.title}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                      {modelLabel}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteConversation(conv.id)}
                    aria-label={`Delete conversation ${conv.title}`}
                    className="rounded-md p-1 text-slate-400 opacity-70 transition-opacity hover:text-rose-600 group-hover:opacity-100 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </aside>
  );
}

