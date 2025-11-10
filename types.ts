
export interface FileAttachment {
  name: string;
  type: string;
  // base64 encoded string
  data: string;
}

export interface WorkspaceFile {
  name: string;
  path: string;
}

export interface Source {
  title: string;
  uri: string;
}

export interface FileLink {
  title: string;
  filename: string;
}

export interface BaseMessage {
  id: string;
  role: 'user' | 'model';
  isTask?: boolean; // Add to base message for easier filtering
}

export interface UserMessage extends BaseMessage {
  role: 'user';
  content: string[];
  currentIndex: number;
  filesByVersion?: Record<number, WorkspaceFile[]>;
}

// Represents a single step/output within a task
export interface TaskStep {
  type: 'chat' | 'reason' | 'status';
  content: string; // The text content
}

export interface ModelMessage extends BaseMessage {
  role: 'model';
  // Standard response properties
  content: string[];
  currentIndex: number;
  
  // TaskScript properties
  isTask?: boolean;
  taskTitle?: string;
  taskStatus?: 'active' | 'completed';
  taskSummary?: string;
  steps?: TaskStep[];
  rawTaskScriptContent?: string;

  // Existing properties
  reasoning?: string;
  sources?: Source[];
  image?: { path: string; mimeType: string; };
  generatingPrompt?: string;
  wasWebSearch?: boolean;
  wasThinking?: boolean;
  wasImageGen?: boolean;
}

export type Message = UserMessage | ModelMessage;

export interface ParserResult {
  steps: TaskStep[];
  summary?: string;
  isComplete: boolean;
  contextAdd: string[];
  contextRemove: string[];
  editedFiles: string[];
}