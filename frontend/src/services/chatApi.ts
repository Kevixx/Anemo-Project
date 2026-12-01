import { requestJson } from './httpClient';
import type { ChatMessage } from '../types/domain';

export interface ChatAskResponse {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

export async function askVideoQuestion(
  videoId: string,
  question: string,
): Promise<ChatAskResponse> {
  return requestJson<ChatAskResponse>(`/videos/${videoId}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });
}
