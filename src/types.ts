export interface ChatUser {
  id: string;
  name: string;
}

export interface ChatMessage {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  createdAt: number;
  readBy?: Record<string, boolean>;
}
