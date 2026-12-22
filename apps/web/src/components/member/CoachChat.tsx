import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import Button from '@/components/ui/Button';
import {
  AgentServiceError,
  sendCoachMessage,
  type CoachLoggedItem,
} from '@/services/agentService';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  logged?: CoachLoggedItem[];
};

interface CoachChatProps {
  userId: string;
  orgId: string;
  localDate: Date;
}

export default function CoachChat({ userId, orgId, localDate }: CoachChatProps) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: "Hi! Ask me about today's menu or your nutrition goals.",
    },
  ]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || isSending) return;

    setMessages((current) => [...current, { role: 'user', content: message }]);
    setDraft('');
    setIsSending(true);

    try {
      const response = await sendCoachMessage({ orgId, message, localDate });
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: response.reply,
          logged: response.logged,
        },
      ]);
      if (response.logged.length > 0) {
        void queryClient.invalidateQueries({ queryKey: ['logs', userId, orgId] });
      }
    } catch (error) {
      const content =
        error instanceof AgentServiceError && error.status === 429
          ? 'Coach is busy, try again in a minute'
          : error instanceof Error
            ? error.message
            : 'Could not reach the coach. Please try again.';
      setMessages((current) => [...current, { role: 'assistant', content }]);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section className="mb-6 overflow-hidden rounded-xl border border-[#E8EDE8] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="coach-chat-panel"
        onClick={() => setIsOpen((open) => !open)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F7F9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4CAF6A]"
      >
        <span>
          <span className="block text-sm font-semibold text-[#1C3A2A]">
            Nutrition Coach
          </span>
          <span className="mt-0.5 block text-xs text-[#667166]">
            Questions about today&rsquo;s menu and your macros
          </span>
        </span>
        <svg
          aria-hidden="true"
          className={`h-5 w-5 shrink-0 text-[#3A7D52] transition-transform ${isOpen ? 'rotate-180' : ''}`}
          viewBox="0 0 20 20"
          fill="none"
        >
          <path
            d="m5 7.5 5 5 5-5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isOpen && (
        <div id="coach-chat-panel" className="border-t border-[#E8EDE8]">
          <div
            role="log"
            aria-live="polite"
            aria-label="Conversation with nutrition coach"
            className="max-h-80 space-y-3 overflow-y-auto px-4 py-4"
          >
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className="max-w-[85%]">
                  <p
                    className={`whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm ${
                      message.role === 'user'
                        ? 'rounded-br-md bg-[#2D5A3D] text-white'
                        : 'rounded-bl-md bg-[#F0F5F0] text-[#1A1A1A]'
                    }`}
                  >
                    {message.content}
                  </p>
                  {message.role === 'assistant' && message.logged && message.logged.length > 0 && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="text-xs text-[#667166]">Logged:</span>
                      {message.logged.map((item, loggedIndex) => (
                        <span
                          key={`${item.kind}-${item.name}-${loggedIndex}`}
                          className="rounded-full bg-[#EAF4EC] px-2 py-0.5 text-xs text-[#1C3A2A]"
                        >
                          {item.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {isSending && (
              <div className="flex justify-start">
                <p
                  role="status"
                  className="animate-pulse rounded-2xl rounded-bl-md bg-[#F0F5F0] px-3.5 py-2.5 text-sm text-[#667166]"
                >
                  Coach is thinking…
                </p>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 border-t border-[#E8EDE8] p-3"
          >
            <label className="sr-only" htmlFor="coach-chat-input">
              Message the nutrition coach
            </label>
            <textarea
              id="coach-chat-input"
              rows={1}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask about today's menu…"
              disabled={isSending}
              className="max-h-28 min-h-11 flex-1 resize-y rounded-xl border border-[#D0D9D0] bg-white px-3.5 py-2.5 text-sm text-[#1A1A1A] outline-none placeholder:text-[#8A948A] focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25 disabled:opacity-60"
            />
            <Button
              type="submit"
              size="sm"
              isLoading={isSending}
              disabled={!draft.trim()}
              className="min-h-11 shrink-0"
            >
              Send
            </Button>
          </form>
        </div>
      )}
    </section>
  );
}
