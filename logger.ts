export interface LogEntry {
  timestamp: Date;
  message: string;
  level: 'log' | 'error' | 'stream';
}

type Subscriber = (logs: LogEntry[]) => void;

class Logger {
  private logs: LogEntry[] = [];
  private subscribers: Subscriber[] = [];
  private readonly MAX_LOGS = 200;

  private addLog(message: string, level: LogEntry['level']) {
    const entry: LogEntry = {
      timestamp: new Date(),
      message,
      level,
    };
    this.logs.push(entry);
    if (this.logs.length > this.MAX_LOGS) {
      this.logs.shift();
    }
    this.notifySubscribers();
  }

  private notifySubscribers() {
    this.subscribers.forEach(callback => callback(this.logs));
  }

  log(message: string) {
    this.addLog(message, 'log');
  }

  error(message: string) {
    this.addLog(message, 'error');
  }
  
  // Special type for raw stream to allow for different styling
  stream(message: string) {
     this.addLog(message, 'stream');
  }
  
  clear() {
    this.logs = [];
    this.notifySubscribers();
  }

  subscribe(callback: Subscriber) {
    this.subscribers.push(callback);
  }

  unsubscribe(callback: Subscriber) {
    this.subscribers = this.subscribers.filter(cb => cb !== callback);
  }
  
  getLogs(): LogEntry[] {
    return this.logs;
  }
}

export const logger = new Logger();
