import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthProvider } from '../contexts/AuthContext';
import { ThemeProvider } from '../contexts/ThemeContext';
import { setAccessToken } from '../services/api';
import { chatService } from '../services/chatService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWorkspace() {
  setAccessToken('valid-jwt');
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={['/workspace']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe('Phase 2 AI Document Agent Workspace', () => {
  it('disables chat and conversation creation until a PDF completes processing', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: '11111111-1111-1111-1111-111111111111',
            full_name: 'Alex Morgan',
            email: 'alex@company.com',
            created_at: '2026-12-11T05:00:00Z',
          }),
        );
      }
      if (url.includes('/api/documents')) {
        return Promise.resolve(
          jsonResponse({
            documents: [
              {
                id: 'doc-1',
                filename: 'handbook.pdf',
                status: 'extracting_text',
                file_size: 2048,
                page_count: 3,
                created_at: '2026-12-11T05:00:00Z',
                updated_at: '2026-12-11T05:00:00Z',
              },
            ],
          }),
        );
      }
      if (url.includes('/api/conversations/models')) {
        return Promise.resolve(
          jsonResponse([
            { id: 'nova-micro', label: 'Amazon Nova Micro', description: 'Fast' },
            { id: 'nova-lite', label: 'Amazon Nova Lite', description: 'Balanced' },
            { id: 'nova-pro', label: 'Amazon Nova Pro', description: 'Pro' },
          ]),
        );
      }
      return Promise.resolve(jsonResponse([]));
    });

    renderWorkspace();

    expect(await screen.findByText('handbook.pdf')).toBeInTheDocument();
    expect(screen.getByText('Extracting text')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /new conversation/i })).toBeDisabled();
    expect(screen.getByLabelText(/ask a question/i)).toBeDisabled();
  });

  it('supports multi-PDF upload progress, model selection, message submission, and source citations', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: '11111111-1111-1111-1111-111111111111',
            full_name: 'Alex Morgan',
            email: 'alex@company.com',
            created_at: '2026-12-11T05:00:00Z',
          }),
        );
      }
      if (url.includes('/api/documents')) {
        return Promise.resolve(jsonResponse({ documents: [] }));
      }
      if (url.includes('/api/conversations/models')) {
        return Promise.resolve(
          jsonResponse([
            { id: 'nova-micro', label: 'Amazon Nova Micro', description: 'Fast' },
            { id: 'nova-lite', label: 'Amazon Nova Lite', description: 'Balanced' },
            { id: 'nova-pro', label: 'Amazon Nova Pro', description: 'Pro' },
          ]),
        );
      }
      if (url.endsWith('/api/conversations') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return Promise.resolve(
          jsonResponse(
            {
              id: 'conv-1',
              selected_model: body.selected_model,
              title: 'New Conversation',
              created_at: '2026-12-11T05:05:00Z',
              updated_at: '2026-12-11T05:05:00Z',
            },
            201,
          ),
        );
      }
      if (url.includes('/api/conversations/conv-1/messages') && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse(
            {
              user_message: {
                id: 'msg-1',
                role: 'user',
                content: 'What is the refund window?',
                sources: [],
                created_at: '2026-12-11T05:06:00Z',
              },
              assistant_message: {
                id: 'msg-2',
                role: 'assistant',
                content: 'Refunds are available within 14 days of purchase.',
                sources: [
                  {
                    document_id: 'doc-1',
                    filename: 'policy.pdf',
                    page_number: 2,
                    score: 0.91,
                  },
                ],
                created_at: '2026-12-11T05:06:01Z',
              },
            },
            201,
          ),
        );
      }
      return Promise.resolve(jsonResponse([]));
    });

    vi.spyOn(chatService, 'uploadDocuments').mockImplementation(async (files, onProgress) => {
      onProgress?.(60);
      return files.map((file, index) => ({
        id: `doc-${index + 1}`,
        filename: file.name,
        status: 'completed' as const,
        file_size: file.size,
        page_count: 4,
        created_at: '2026-12-11T05:01:00Z',
        updated_at: '2026-12-11T05:01:05Z',
      }));
    });

    renderWorkspace();
    expect(await screen.findByText('Alex Morgan')).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/upload pdf files/i) as HTMLInputElement;
    const pdf1 = new File(['%PDF-1.4'], 'policy.pdf', { type: 'application/pdf' });
    const pdf2 = new File(['%PDF-1.4'], 'terms.pdf', { type: 'application/pdf' });
    await user.upload(fileInput, [pdf1, pdf2]);

    expect(await screen.findByText('policy.pdf')).toBeInTheDocument();
    expect(screen.getByText('terms.pdf')).toBeInTheDocument();
    expect(screen.getAllByText('Completed').length).toBe(2);

    // Select Amazon Nova Pro and create a conversation
    await user.selectOptions(screen.getByLabelText(/select amazon nova model/i), 'nova-pro');
    await user.click(screen.getByRole('button', { name: /new conversation/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/ask a question/i)).not.toBeDisabled();
    });

    // Submit question and verify grounded answer + source reference
    await user.type(screen.getByLabelText(/ask a question/i), 'What is the refund window?');
    await user.click(screen.getByRole('button', { name: /send message/i }));

    expect(
      await screen.findByText('Refunds are available within 14 days of purchase.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Page 2')).toBeInTheDocument();
  });
});

