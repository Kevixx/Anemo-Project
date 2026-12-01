import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { AlertBanner } from '../../components/AlertBanner';
import { askVideoQuestion } from '../../services/chatApi';
import type { ChatMessage } from '../../types/domain';
import { formatPreciseTimestamp } from '../player/formatters';
import { parseMessageSegments } from './timestampLinks';

interface VideoChatPanelProps {
  videoId: string;
  messages: ChatMessage[];
  hasContext: boolean;
  onSeek: (seconds: number) => void;
  onMessagesAdded: (added: ChatMessage[]) => void;
}

const STARTER_PROMPTS = [
  'List all species seen',
  'Find the most active moments',
  'Any interactions between animals?',
] as const;

export function VideoChatPanel({
  videoId,
  messages,
  hasContext,
  onSeek,
  onMessagesAdded,
}: VideoChatPanelProps) {
  const [question, setQuestion] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, isSending]);

  const submitQuestion = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setError(null);
    setQuestion('');

    try {
      const response = await askVideoQuestion(videoId, trimmed);
      onMessagesAdded([response.user_message, response.assistant_message]);
    } catch (err) {
      setQuestion(trimmed);
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section className="chat-panel" aria-label="Ask the video assistant">
      <div className="chat-panel__header">
        <div>
          <h2 className="chat-panel__title">Ask the Video</h2>
          <p className="chat-panel__sub">
            Ask questions about species, counts, or activity — click any timestamp to jump there.
          </p>
        </div>
        {messages.length > 0 ? (
          <span className="summary-pill summary-pill--muted">
            {messages.length} {messages.length === 1 ? 'message' : 'messages'}
          </span>
        ) : null}
      </div>

      {!hasContext ? (
        <p className="chat-panel__hint">
          Tip: Run <strong>Scan Video</strong> above first so answers are grounded in sampled keyframes.
        </p>
      ) : null}

      <div className="chat-starters" role="group" aria-label="Starter questions">
        {STARTER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="chat-starter-chip"
            disabled={isSending}
            onClick={() => void submitQuestion(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>

      {error ? (
        <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />
      ) : null}

      {messages.length > 0 || isSending ? (
        <div className="chat-feed" role="log" aria-live="polite">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const segments = isUser ? null : parseMessageSegments(msg.content);

            return (
              <div
                key={msg.id}
                className={`chat-bubble ${isUser ? 'chat-bubble--user' : 'chat-bubble--assistant'}`}
              >
                <div className="chat-bubble__text">
                  {isUser
                    ? msg.content
                    : segments?.map((segment, index) =>
                        segment.type === 'timestamp' ? (
                          <button
                            key={`${msg.id}-ts-${index}`}
                            type="button"
                            className="chat-ts-link"
                            onClick={() => onSeek(segment.seconds)}
                            title={`Jump to ${segment.label}`}
                          >
                            {segment.label}
                          </button>
                        ) : (
                          <span key={`${msg.id}-txt-${index}`}>{segment.text}</span>
                        ),
                      )}
                </div>

                {!isUser && msg.cited_timestamps.length > 0 ? (
                  <div className="chat-bubble__citations">
                    <span className="chat-bubble__citations-label">Jump to:</span>
                    {msg.cited_timestamps.map((ts) => (
                      <button
                        key={`${msg.id}-cite-${ts}`}
                        type="button"
                        className="timestamp-chip chat-cite-btn"
                        onClick={() => onSeek(ts)}
                        title={`Seek video to ${formatPreciseTimestamp(ts)}`}
                      >
                        {formatPreciseTimestamp(ts)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}

          {isSending ? (
            <div className="chat-bubble chat-bubble--assistant chat-bubble--thinking">
              <span className="spinner spinner--xs" aria-hidden="true" />
              <span>Analysing clip findings…</span>
            </div>
          ) : null}

          <div ref={feedEndRef} />
        </div>
      ) : null}

      <form className="chat-composer" onSubmit={handleSubmit}>
        <input
          type="text"
          className="form-input chat-composer__input"
          placeholder="Ask e.g. When did an octopus appear?"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          disabled={isSending}
          aria-label="Ask a question about this video"
        />
        <button
          type="submit"
          className="btn btn--primary btn--sm chat-composer__send"
          disabled={isSending || !question.trim()}
          aria-label="Send question"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path d="M22 2 11 13" strokeLinecap="round" strokeLinejoin="round" />
            <path
              d="m22 2-7 20-4-9-9-4 20-7Z"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Ask</span>
        </button>
      </form>
    </section>
  );
}
