export interface ChatUser {
  id: string;
  name: string;
  photoURL?: string;
  authType?: "google";
}

export interface ChatMessage {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  senderPhotoURL?: string;
  createdAt: number;
  readBy?: Record<string, boolean>;
}

export interface OnlineUser {
  id: string;
  name: string;
  photoURL?: string;
}

