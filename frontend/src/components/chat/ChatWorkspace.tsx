import { useState, type FormEvent } from 'react';
import { BookOpen, Bot, Cpu, FileText, Loader2, Send, Sparkles, User } from 'lucide-react';
import type { ChatMessage, Conversation, ModelOption } from '../../types/chat';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

interface ChatWorkspaceProps {
  hasCompletedDocuments: boolean;
  activeConversation: Conversation | null;
  messages: ChatMessage[];
  models: ModelOption[];
  isSending: boolean;
  isLoadingHistory: boolean;
  chatError: string | null;
  onSendMessage: (question: string) => Promise<void>;
}

export function ChatWorkspace({
  hasCompletedDocuments,
  activeConversation,
  messages,
  models,
  isSending,
  isLoadingHistory,
  chatError,
  onSendMessage,
}: ChatWorkspaceProps) {
  const [question, setQuestion] = useState('');

  const canChat = Boolean(hasCompletedDocuments && activeConversation && !isSending);
  const pinnedModelLabel = activeConversation
    ? models.find((m) => m.id === activeConversation.selected_model)?.label ??
      activeConversation.selected_model
    : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || !canChat) return;

    setQuestion('');
    await onSendMessage(trimmed);
  }

  return (
    <section className="flex min-h-[60vh] flex-col bg-auth-grid bg-slate-50/70 dark:bg-slate-950 lg:h-[calc(100vh-4rem)]">
      {/* Conversation Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-5 py-3.5 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-900/80">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
            {activeConversation ? activeConversation.title : 'AI Document Assistant'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Answers are strictly grounded in your uploaded PDFs with page citations.
          </p>
        </div>

        {pinnedModelLabel && (
          <div
            title="To switch models, start a new conversation."
            className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>{pinnedModelLabel}</span>
          </div>
        )}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {chatError && <Alert variant="error">{chatError}</Alert>}

          {isLoadingHistory ? (
            <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand-600" />
              <span>Loading conversation...</span>
            </div>
          ) : !hasCompletedDocuments ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-soft dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-600 dark:text-brand-400">
                <BookOpen className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Upload a PDF to get started
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                Upload one or more PDF documents in the left panel. Once processing completes,
                choose an Amazon Nova model and start asking questions.
              </p>
            </div>
          ) : !activeConversation ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-soft dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-600 dark:text-brand-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Select a Nova model &amp; start a conversation
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                Your documents are indexed and ready. Pick Amazon Nova Micro, Lite, or Pro in
                the sidebar and click <strong>New Conversation</strong>.
              </p>
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-soft dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-600 dark:text-brand-400">
                <Bot className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Ask anything about your uploaded PDFs
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                Using <strong>{pinnedModelLabel}</strong>. Every answer is grounded strictly in
                your documents with source filenames and page numbers.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 text-white shadow-sm">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] space-y-2.5 rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                      isUser
                        ? 'bg-brand-600 text-white dark:bg-brand-500'
                        : 'border border-slate-200/90 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {!isUser && msg.sources && msg.sources.length > 0 && (
                      <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Sources
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.sources.map((src, idx) => (
                            <span
                              key={`${src.document_id}-${src.page_number}-${idx}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              <FileText className="h-3 w-3 text-brand-600 dark:text-brand-400" />
                              <span>{src.filename}</span>
                              <span className="text-slate-400">&middot;</span>
                              <span>Page {src.page_number}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {isUser && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 text-white shadow-sm">
                <Bot className="h-4 w-4" />
              </div>
              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
                <span>Searching documents &amp; generating answer...</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Message Input Bar */}
      <div className="border-t border-slate-200/80 bg-white/90 px-4 py-3.5 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-900/80 sm:px-6">
        <form onSubmit={handleSubmit} className="mx-auto flex max-w-3xl items-center gap-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={!canChat}
            placeholder={
              !hasCompletedDocuments
                ? 'Upload and process a PDF first...'
                : !activeConversation
                  ? 'Select a model and click New Conversation...'
                  : 'Ask a question about your uploaded PDFs...'
            }
            aria-label="Ask a question"
            className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 shadow-sm transition-colors placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-900"
          />

          <Button
            type="submit"
            disabled={!canChat || !question.trim()}
            isLoading={isSending}
            aria-label="Send message"
            className="h-11 px-4"
          >
            <span className="inline-flex items-center gap-1.5">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </span>
          </Button>
        </form>
      </div>
    </section>
  );
}

