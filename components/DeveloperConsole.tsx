
import React, { useState, useEffect, useRef } from 'react';
import { Message, ModelMessage } from '../types';
import { workspace as WorkspaceManagerInstance, FsNode } from '../workspace';
import { logger, LogEntry } from '../logger';
import { CloseIcon, FolderIcon, FileIcon as GenericFileIcon, DownloadIcon } from './icons';

// Simple drag handler hook
const useDraggable = (ref: React.RefObject<HTMLDivElement>) => {
  const [position, setPosition] = useState({ x: 50, y: 50 });
  const dragInfo = useRef({ isDragging: false, offsetX: 0, offsetY: 0 });

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.no-drag')) return;
    dragInfo.current = {
      isDragging: true,
      offsetX: e.clientX - ref.current!.getBoundingClientRect().left,
      offsetY: e.clientY - ref.current!.getBoundingClientRect().top,
    };
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!dragInfo.current.isDragging) return;
    setPosition({
      x: e.clientX - dragInfo.current.offsetX,
      y: e.clientY - dragInfo.current.offsetY,
    });
  };

  const onMouseUp = () => {
    dragInfo.current.isDragging = false;
  };

  useEffect(() => {
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  return { position, onMouseDown };
};

const FileTree: React.FC<{ node: FsNode; name: string; path: string; onFileClick: (path: string) => void }> = ({ node, name, path, onFileClick }) => {
  const [isOpen, setIsOpen] = useState(true);

  if (node.type === 'directory') {
    return (
      <div className="ml-4">
        <div onClick={() => setIsOpen(!isOpen)} className="flex items-center gap-2 cursor-pointer hover:bg-zinc-700/50 rounded px-1 py-0.5">
          <FolderIcon className="w-4 h-4 text-yellow-400" />
          <span className="font-mono text-sm">{name}/</span>
        </div>
        {isOpen && Object.entries(node.children).map(([childName, childNode]) => (
          <FileTree key={childName} node={childNode} name={childName} path={`${path}/${childName}`} onFileClick={onFileClick} />
        ))}
      </div>
    );
  } else {
    return (
      <div 
        onClick={() => onFileClick(path)}
        className="ml-4 flex items-center gap-2 cursor-pointer hover:bg-zinc-700/50 rounded px-1 py-0.5"
      >
        <GenericFileIcon className="w-4 h-4 text-zinc-400" />
        <span className="font-mono text-sm">{name}</span>
      </div>
    );
  }
};

const WorkspaceViewer: React.FC<{ workspace: typeof WorkspaceManagerInstance }> = ({ workspace }) => {
  const [tree, setTree] = useState(workspace.getFileSystemTree());
  const [selectedFile, setSelectedFile] = useState<{ path: string; content: string; mimeType: string } | null>(null);

  useEffect(() => {
    // This is a simple way to refresh. A more robust solution might use an event emitter from the workspace.
    const interval = setInterval(() => {
      setTree(workspace.getFileSystemTree());
    }, 1000);
    return () => clearInterval(interval);
  }, [workspace]);
  
  const handleFileClick = (path: string) => {
    const file = workspace.getFile(path);
    if (file) {
      setSelectedFile({ path, ...file });
    }
  };

  return (
    <div className="flex h-full">
      <div className="w-1/3 border-r border-zinc-700/50 overflow-y-auto p-2">
        <FileTree node={tree} name="root" path="" onFileClick={handleFileClick} />
      </div>
      <div className="w-2/3 overflow-auto p-4">
        {selectedFile ? (
          <div>
            <h4 className="font-mono text-zinc-400 border-b border-zinc-700/50 pb-1 mb-2">{selectedFile.path}</h4>
            {selectedFile.mimeType.startsWith('image/') ? (
               <img src={`data:${selectedFile.mimeType};base64,${selectedFile.content}`} alt={selectedFile.path} className="max-w-full rounded-lg" />
            ) : (
              <pre className="text-sm whitespace-pre-wrap break-all">{selectedFile.content}</pre>
            )}
          </div>
        ) : (
          <div className="text-zinc-500">Select a file to view its content.</div>
        )}
      </div>
    </div>
  );
};

const Downloads: React.FC<{ messages: Message[], workspace: typeof WorkspaceManagerInstance }> = ({ messages, workspace }) => {
    const downloadFile = (filename: string, content: string, type: string) => {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleDownloadFormattedChat = () => {
        const formatted = messages.map(msg => {
            const content = msg.role === 'user'
                ? msg.content[msg.currentIndex]
                : (msg as ModelMessage).rawTaskScriptContent || msg.content[msg.currentIndex];
            return `${msg.role.toUpperCase()}:\n${content}\n\n---\n`;
        }).join('');
        downloadFile('chat_history.txt', formatted, 'text/plain');
    };

    const handleDownloadRawChat = () => {
        const rawJson = JSON.stringify(messages, null, 2);
        downloadFile('chat_history_raw.json', rawJson, 'application/json');
    };
    
    const handleDownloadWorkspaceContext = () => {
        const contextJson = workspace.generateSharedContext();
        downloadFile('workspace_context.json', contextJson, 'application/json');
    };

    const handleDownloadLogs = () => {
        const logs = logger.getLogs();
        const formattedLogs = logs.map(log => 
            `[${log.timestamp.toISOString()}] [${log.level.toUpperCase()}] ${log.message}`
        ).join('\n');
        downloadFile('console_logs.txt', formattedLogs, 'text/plain');
    };

    return (
        <div className="p-4 space-y-4">
            <h3 className="text-lg font-semibold">Export Data</h3>
            <div className="flex flex-col items-start gap-3">
                <button onClick={handleDownloadFormattedChat} className="flex items-center gap-2 bg-zinc-700 hover:bg-zinc-600 px-4 py-2 rounded-lg transition-colors">
                    <DownloadIcon className="w-5 h-5"/>
                    <span>Download Chat History (.txt)</span>
                </button>
                 <button onClick={handleDownloadRawChat} className="flex items-center gap-2 bg-zinc-700 hover:bg-zinc-600 px-4 py-2 rounded-lg transition-colors">
                    <DownloadIcon className="w-5 h-5"/>
                    <span>Download Raw Chat State (.json)</span>
                </button>
                 <button onClick={handleDownloadWorkspaceContext} className="flex items-center gap-2 bg-zinc-700 hover:bg-zinc-600 px-4 py-2 rounded-lg transition-colors">
                    <DownloadIcon className="w-5 h-5"/>
                    <span>Download Workspace Context (.json)</span>
                </button>
                <button onClick={handleDownloadLogs} className="flex items-center gap-2 bg-zinc-700 hover:bg-zinc-600 px-4 py-2 rounded-lg transition-colors">
                    <DownloadIcon className="w-5 h-5"/>
                    <span>Download Logs (.txt)</span>
                </button>
            </div>
        </div>
    );
};

const testPrompts = [
  {
    title: 'Simple Reasoning (Standalone)',
    description: 'Tests the $$reason command outside of a task.',
    prompt: 'Just reason about the best way to greet a user in a new chat application. Don\'t use a task.',
  },
  {
    title: 'Create Simple File',
    description: 'Tests the $$edit command to create a new file.',
    prompt: 'Create a file named "hello.txt" with the content "Hello, world!".',
  },
  {
    title: 'Create & Modify File',
    description: 'Tests $$edit to create, then $$edit again to overwrite.',
    prompt: 'Create a file "config.json" with \'{"theme": "dark"}\'. Then, rewrite the file to change the theme to "light" and add a font size.',
  },
  {
    title: 'Create Directory',
    description: 'Tests the $$mkdir command.',
    prompt: 'Create a new directory called "assets".',
  },
  {
    title: 'Stress Test: Complex File Structure',
    description: 'Tests multiple $$mkdir and $$edit commands in one response.',
    prompt: 'Create a project structure for a simple website. It should have a root "index.html" file, a "css" folder with "style.css" inside, and a "js" folder with "script.js" inside. Populate each file with some basic placeholder content.',
  },
  {
    title: 'Basic Task',
    description: 'Tests the full $$task -> $$task_completed loop.',
    prompt: 'Use a task to write a short story about a robot discovering music. The story should be in a file named "story.txt".',
  },
  {
    title: 'Download Link Generation',
    description: 'Tests the Markdown link format for file downloads.',
    prompt: 'Write a haiku about winter into a file named "haiku.txt" and then give me a download link for it.',
  },
  {
    title: 'Parser Stress Test (Special Chars)',
    description: 'Tests if the parser correctly handles escaped quotes and dollar signs.',
    prompt: 'Create a file named "test.txt" and put the following content inside: "This is a test with characters like \\"quotes\\" and dollar signs like \\$\\$."',
  },
  {
    title: 'Full Feature Test',
    description: 'A complex prompt to test multiple features in sequence.',
    prompt: 'I heard you have cool new features. Let\'s try them out. First, reason about your plan outside of a task. Then, start a task to create a python file, write a simple "hello world" function in it, and then use $$edit to add a comment above the function. Finally, provide a summary of what you did and complete the task.',
  },
  {
    title: 'Context Add: Missing Info',
    description: 'Tests if AI uses `$$add_context` when it realizes information is missing.',
    prompt: "Create `part1.txt` with 'The first rule of Fight Club is...'. Then create `part2.txt` with 'you do not talk about Fight Club.'. Remove `part2.txt` from context. Now, state the first rule of Fight Club completely. You should realize you only have half, add `part2.txt` back to context, and then answer."
  },
  {
    title: 'Context Remove: Hygiene',
    description: 'Tests if AI proactively removes unneeded files from context.',
    prompt: "Create `v1_component.js` and `v2_component.js`, where v2 is a refactored version of v1. After confirming v2 is complete, create a file `main.js` that imports and uses ONLY `v2_component.js`. Then, remove `v1_component.js` from the context to prevent future confusion."
  },
  {
    title: 'Context Reasoning',
    description: 'Tests if the AI explains its context management decisions.',
    prompt: "Create three files: `plan.md`, `specs.md`, and `notes.md`. Now, I'm going to ask you a question only about the technical specifications. Before you answer, please remove the other two files from the context and use the $$reason command to explain why."
  },
  {
    title: 'Context Error Handling: Missing File',
    description: 'Tests AI\'s response when asked about a non-existent file.',
    prompt: "Create `fileA.txt`. Now, please summarize the contents of `@fileC.txt` for me."
  },
  {
    title: 'History Summary: Refactor Task',
    description: 'Tests if complex tool usage is summarized for model history.',
    prompt: "Start a task to refactor a project. First, create `app_v1.js`. Then, create `app_v2.js` by rewriting v1 and adding a new feature. Finally, remove `app_v1.js` from context and complete the task. The goal is to ensure the history sent in the next turn is a summary, not the raw script."
  },
  {
    title: 'Standalone Context Management',
    description: 'Tests using context commands without a task wrapper.',
    prompt: "Create a file called `ephemeral.txt`. Now, without using a task, remove `ephemeral.txt` from the context."
  },
  {
    title: 'Forced Context Fetch',
    description: 'Forces the AI to re-add a file it previously removed.',
    prompt: "Create a file `recipe.txt` with ingredients for a cake. Then, remove it from your context. Now, tell me the second ingredient from `recipe.txt`."
  },
  {
    title: 'Multi-File Context Switching',
    description: 'Tests removing multiple files to focus on one.',
    prompt: "I'm working on a web project. Create `index.html`, `style.css`, and `script.js`. Now, I want to focus only on the styling. Please remove the HTML and JS files from the context."
  },
  {
    title: 'Complex Task with Context Ops',
    description: 'Tests merging files and cleaning context within a single task.',
    prompt: "Start a task named 'Doc Consolidation'. Create `part1.md` and `part2.md`. Then, rewrite `part1.md` to include the content of `part2.md`. After that, remove `part2.md` from the context. Complete the task."
  },
  {
    title: 'User Reference vs. Context',
    description: 'Tests if AI correctly prioritizes a user\'s @-mention.',
    prompt: "Create `file1.txt` and `file2.txt`. Remove both from context. Now, please summarize `@file1.txt` for me."
  }
];

const TestPrompts: React.FC<{ onSelectPrompt: (prompt: string) => void }> = ({ onSelectPrompt }) => {
  return (
    <div className="p-4 space-y-3">
      {testPrompts.map((p, index) => (
        <div key={index} className="bg-zinc-800/60 p-3 rounded-lg">
          <h4 className="font-semibold text-zinc-200">{p.title}</h4>
          <p className="text-sm text-zinc-400 mb-2">{p.description}</p>
          <button
            onClick={() => onSelectPrompt(p.prompt)}
            className="text-sm bg-zinc-700 hover:bg-zinc-600 px-3 py-1 rounded-md transition-colors"
          >
            Use this prompt
          </button>
        </div>
      ))}
    </div>
  );
};


export const DeveloperConsole: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  messages: Message[];
  workspace: typeof WorkspaceManagerInstance;
  onSelectPrompt: (prompt: string) => void;
}> = ({ isOpen, onClose, messages, workspace, onSelectPrompt }) => {
  const [activeTab, setActiveTab] = useState('logs');
  const [logs, setLogs] = useState<LogEntry[]>(logger.getLogs());
  const consoleRef = useRef<HTMLDivElement>(null);
  const { position, onMouseDown } = useDraggable(consoleRef);
  const logContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleNewLog = (newLogs: LogEntry[]) => {
      setLogs([...newLogs]);
    };
    logger.subscribe(handleNewLog);
    return () => logger.unsubscribe(handleNewLog);
  }, []);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  if (!isOpen) return null;

  const getLogColor = (level: 'log' | 'error' | 'stream') => {
    switch(level) {
        case 'error': return 'text-red-400';
        case 'stream': return 'text-zinc-500';
        default: return 'text-zinc-300';
    }
  }

  const tabs = [
    { id: 'logs', label: 'Logs' },
    { id: 'workspace', label: 'Workspace' },
    { id: 'downloads', label: 'Downloads' },
    { id: 'prompts', label: 'Test Prompts' },
  ];

  return (
    <div
      ref={consoleRef}
      className="fixed z-[100] w-[800px] h-[500px] max-w-[90vw] max-h-[80vh] bg-zinc-900/80 backdrop-blur-md border border-zinc-700 rounded-2xl shadow-2xl flex flex-col text-zinc-200 resize overflow-hidden"
      style={{ top: position.y, left: position.x }}
    >
      <div onMouseDown={onMouseDown} className="h-10 bg-zinc-800/80 flex items-center justify-between px-4 cursor-move flex-shrink-0">
        <h2 className="font-semibold">Developer Console</h2>
        <button onClick={onClose} className="p-1 rounded-full hover:bg-zinc-700 no-drag">
          <CloseIcon className="w-5 h-5" />
        </button>
      </div>
      <div className="border-b border-zinc-700/50 px-2 flex-shrink-0 no-drag">
        <div className="flex gap-2">
            {tabs.map(tab => (
                 <button 
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === tab.id 
                        ? 'border-zinc-200 text-zinc-200' 
                        : 'border-transparent text-zinc-500 hover:text-zinc-300'
                    }`}
                >
                    {tab.label}
                </button>
            ))}
        </div>
      </div>
      <div className="flex-grow overflow-auto">
        {activeTab === 'logs' && (
          <div ref={logContainerRef} className="p-2 h-full overflow-y-auto">
            {logs.map(log => (
              <div key={log.timestamp.getTime()} className="flex gap-2 font-mono text-xs py-0.5">
                <span className="text-zinc-600 flex-shrink-0">{log.timestamp.toLocaleTimeString()}</span>
                <p className={`whitespace-pre-wrap break-all ${getLogColor(log.level)}`}>{log.message}</p>
              </div>
            ))}
          </div>
        )}
        {activeTab === 'workspace' && <WorkspaceViewer workspace={workspace} />}
        {activeTab === 'downloads' && <Downloads messages={messages} workspace={workspace} />}
        {activeTab === 'prompts' && <TestPrompts onSelectPrompt={onSelectPrompt} />}
      </div>
    </div>
  );
};
