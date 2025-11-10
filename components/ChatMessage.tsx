
import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Message, UserMessage, ModelMessage, WorkspaceFile } from '../types.ts';
import { workspace } from '../workspace.ts';
import { StatusUpdate } from './StatusUpdate.tsx';
import { 
  CopyIcon, 
  CheckIcon, 
  RegenerateIcon, 
  ChevronLeftIcon, 
  ChevronRightIcon, 
  EditIcon, 
  CloseIcon,
  FileIcon,
  ChevronDownIcon,
  LightbulbIcon,
  DownloadIcon,
  TaskIcon,
} from './icons.tsx';
import { TextShimmer } from './TextShimmer.tsx';

interface ChatMessageProps {
  message: Message;
  isStreaming?: boolean;
  isSearching?: boolean;
  isThinking?: boolean;
  isLastMessage?: boolean;
  isEditing?: boolean;
  onStartEdit?: () => void;
  onCancelEdit?: () => void;
  onConfirmEdit?: (messageId: string, newContent: string) => void;
  onRegenerate?: () => void;
  onSetResponseIndex?: (index: number) => void;
  onSwitchBranch?: (messageId: string, newIndex: number) => void;
  onDownloadFile?: (filename: string) => void;
}

const EditView: React.FC<{
  message: UserMessage;
  onConfirm: (messageId: string, newContent: string) => void;
  onCancel: () => void;
}> = ({ message, onConfirm, onCancel }) => {
  const [editText, setEditText] = useState(message.content[message.currentIndex]);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.focus();
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
      textarea.selectionStart = textarea.selectionEnd = textarea.value.length;
    }
  }, []);

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setEditText(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${e.target.scrollHeight}px`;
  };
  
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleConfirm();
    } else if (e.key === 'Escape') {
      onCancel();
    }
  };

  const handleConfirm = () => {
    if (editText.trim()) {
      onConfirm(message.id, editText.trim());
    }
  };

  return (
    <div className="w-full max-w-xl">
      <div className="w-full bg-zinc-700/80 rounded-2xl p-2 focus-within:ring-2 focus-within:ring-zinc-500">
        <textarea
          ref={textareaRef}
          value={editText}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          className="w-full bg-transparent text-lg text-zinc-200 px-3 py-3 focus:outline-none resize-none overflow-hidden"
          placeholder={'Ask anything...'}
          rows={1}
        />
      </div>
      <div className="flex justify-end gap-2 mt-2">
        <button 
          onClick={handleConfirm}
          className="p-2 rounded-full hover:bg-zinc-700 text-zinc-300" 
          aria-label="Save changes"
        >
          <CheckIcon className="w-5 h-5" />
        </button>
        <button 
          onClick={onCancel}
          className="p-2 rounded-full hover:bg-zinc-700 text-zinc-400" 
          aria-label="Cancel editing"
        >
          <CloseIcon className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

const ImageViewer: React.FC<{ image: { path: string; mimeType: string }, prompt?: string }> = ({ image, prompt = 'generated-image' }) => {
  const file = workspace.getFile(image.path);
  if (!file) return null;

  const imageUrl = `data:${image.mimeType};base64,${file.content}`;

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = imageUrl;
    const extension = image.mimeType.split('/')[1] || 'png';
    const filename = prompt.substring(0, 40).replace(/\s+/g, '_').toLowerCase();
    link.download = `${filename}.${extension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="relative group/image not-prose">
      <img src={imageUrl} alt={prompt} className="rounded-2xl max-w-full" />
      <div className="absolute top-3 right-3 opacity-0 group-hover/image:opacity-100 transition-opacity duration-300">
        <button
          onClick={handleDownload}
          className="p-2 bg-zinc-900/60 hover:bg-zinc-900 backdrop-blur-md rounded-full text-zinc-200 transition-colors"
          aria-label="Download image"
        >
          <DownloadIcon className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

const FilePreview: React.FC<{ fileRef: WorkspaceFile }> = ({ fileRef }) => {
  const file = workspace.getFile(fileRef.path);
  if (!file) return null;

  return (
    <div className="w-28 h-28 rounded-lg overflow-hidden relative group/file bg-zinc-700">
      {file.mimeType.startsWith('image/') ? (
        <img src={`data:${file.mimeType};base64,${file.content}`} alt={fileRef.name} className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
          <FileIcon className="w-10 h-10 text-zinc-400" />
          <p className="text-xs text-zinc-400 mt-2 w-full break-all">{fileRef.name}</p>
        </div>
      )}
    </div>
  )
}

const createMarkdownComponents = (onDownloadFile?: (filename: string) => void) => ({
  pre: ({ node, ...props }: any) => {
    const codeEl = props.children?.[0];
    if (codeEl && codeEl.type === 'code') {
        const codeContent = String(codeEl.props.children).replace(/\n$/, '');
        const language = (codeEl.props.className || '').replace('language-', '');
        const [isCopied, setIsCopied] = useState(false);
        
        const handleCopy = () => {
            navigator.clipboard.writeText(codeContent).then(() => {
                setIsCopied(true);
                setTimeout(() => setIsCopied(false), 2000);
            });
        };

        return (
            <div className="relative group my-4 text-sm animate-fade-in not-prose">
                 <button
                    onClick={handleCopy}
                    className="absolute top-2 right-2 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 bg-zinc-800/50 hover:bg-zinc-700/80 backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100"
                    aria-label={isCopied ? 'Copied!' : 'Copy code'}
                >
                    {isCopied ? <CheckIcon className="w-4 h-4 text-green-400" /> : <CopyIcon className="w-4 h-4" />}
                </button>
                <SyntaxHighlighter
                    style={oneDark}
                    language={language || 'text'}
                    customStyle={{
                        margin: 0,
                        padding: '1rem',
                        borderRadius: '0.75rem',
                        backgroundColor: '#292524',
                    }}
                    codeTagProps={{
                      className: 'text-base'
                    }}
                >
                    {codeContent}
                </SyntaxHighlighter>
            </div>
        );
    }
    return <pre {...props} className="bg-zinc-800 rounded-xl my-4 text-sm font-mono p-4 overflow-x-auto animate-fade-in" />;
  },
  code: ({ node, inline, className, children, ...props }: any) => {
      if (inline) {
          return <code className="bg-zinc-700/50 text-zinc-200 px-1 py-0.5 rounded text-[90%] font-mono" {...props}>{children}</code>
      }
      return <code className={className} {...props}>{children}</code>
  },
  a: ({ node, ...props }: any) => {
    const href = props.href || '';
    const fileMatch = href.match(/^0\/(.*)/);
    if (fileMatch) {
      const filename = fileMatch[1];
      const file = workspace.getFile(filename);

      if (file && file.mimeType.startsWith('image/')) {
        return <img src={`data:${file.mimeType};base64,${file.content}`} alt={props.children} className="rounded-lg max-w-full my-2 not-prose animate-fade-in" />;
      }

      if (onDownloadFile) {
        return (
          <button
            onClick={() => onDownloadFile(filename)}
            className="inline-flex items-center gap-2 bg-zinc-700/80 hover:bg-zinc-700 not-prose text-zinc-200 font-medium px-3 py-1 rounded-lg transition-colors"
          >
            <DownloadIcon className="w-4 h-4" />
            {props.children}
          </button>
        );
      }
    }
    return <a {...props} target="_blank" rel="noopener noreferrer" />
  },
  p: (props: any) => <p className="animate-fade-in" {...props} />,
});

const MarkdownContent: React.FC<{ text: string; onDownloadFile?: (filename: string) => void; }> = ({ text, onDownloadFile }) => {
    const components = React.useMemo(() => createMarkdownComponents(onDownloadFile), [onDownloadFile]);
    return (
        <div className="prose prose-zinc prose-invert max-w-none leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
                {text}
            </ReactMarkdown>
        </div>
    );
};

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  isStreaming = false,
  isSearching = false,
  isThinking = false,
  isLastMessage = false,
  isEditing = false,
  onStartEdit,
  onCancelEdit,
  onConfirmEdit,
  onRegenerate,
  onSetResponseIndex,
  onSwitchBranch,
  onDownloadFile,
}) => {
  const [isCopied, setIsCopied] = useState(false);
  const [isSourcesOpen, setIsSourcesOpen] = useState(false);
  const [isReasoningOpen, setIsReasoningOpen] = useState(true);
  const [isPreTaskReasoningOpen, setIsPreTaskReasoningOpen] = useState(true);

  const handleCopy = (content: string) => {
    navigator.clipboard.writeText(content).then(() => {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    });
  };
  
  if (message.role === 'user') {
    const currentContent = message.content[message.currentIndex];
    const totalVersions = message.content.length;
    const currentFiles = message.filesByVersion?.[message.currentIndex] || [];

    return (
       <div className="group flex flex-col text-lg items-end">
        {isEditing ? (
          <EditView 
            message={message}
            onConfirm={(messageId, newContent) => onConfirmEdit?.(messageId, newContent)}
            onCancel={() => onCancelEdit?.()}
          />
        ) : (
          <>
            <div className="max-w-xl">
              <div className="bg-zinc-800 px-5 py-3 rounded-3xl">
                {currentFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-3">
                    {currentFiles.map((fileRef, index) => (
                       <FilePreview key={index} fileRef={fileRef} />
                    ))}
                  </div>
                )}
                {currentContent && 
                  <div className="text-zinc-200 whitespace-pre-wrap">
                    <MarkdownContent text={currentContent} onDownloadFile={onDownloadFile} />
                  </div>
                }
              </div>
            </div>
            <div className="mt-2 h-6">
              {!isStreaming && (
                <div className="flex items-center justify-end gap-3 text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity focus-within:opacity-100">
                  {totalVersions > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onSwitchBranch?.(message.id, message.currentIndex - 1)}
                        disabled={isStreaming || message.currentIndex === 0}
                        className="p-1 rounded-md hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent"
                        aria-label="Previous version"
                      >
                        <ChevronLeftIcon className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-mono select-none">{message.currentIndex + 1}/{totalVersions}</span>
                      <button
                        onClick={() => onSwitchBranch?.(message.id, message.currentIndex + 1)}
                        disabled={isStreaming || message.currentIndex === totalVersions - 1}
                        className="p-1 rounded-md hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent"
                        aria-label="Next version"
                      >
                        <ChevronRightIcon className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  <button
                    onClick={() => handleCopy(currentContent)}
                    disabled={isStreaming}
                    className="flex items-center gap-1 p-1 rounded-md hover:text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent"
                    aria-label={isCopied ? 'Copied to clipboard' : 'Copy prompt'}
                  >
                    {isCopied ? <CheckIcon className="w-4 h-4 text-green-400" /> : <CopyIcon className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={onStartEdit}
                    disabled={isStreaming}
                    className="flex items-center gap-1 p-1 rounded-md hover:text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent"
                    aria-label="Edit prompt"
                  >
                    <EditIcon className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    )
  }

  // Model message
  const modelMessage = message as ModelMessage;

  if (modelMessage.isTask) {
    const reasons = modelMessage.steps?.filter(s => s.type === 'reason') || [];
    const preTaskReasoning = modelMessage.reasoning;
    const preTaskContent = modelMessage.content?.[modelMessage.currentIndex];

    return (
      <div className="group flex flex-col text-lg items-start w-full">
        {preTaskReasoning && preTaskReasoning.length > 0 && (
          <div className="mb-4 max-w-xl w-full">
            <button
              onClick={() => setIsPreTaskReasoningOpen(!isPreTaskReasoningOpen)}
              className="flex items-center justify-between w-full text-sm font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
              aria-expanded={isPreTaskReasoningOpen}
              aria-controls={`reasoning-list-${message.id}-pretask`}
            >
              <span className="flex items-center gap-2">
                <LightbulbIcon className="w-5 h-5" />
                Reasoning
              </span>
              <ChevronDownIcon className={`w-5 h-5 transition-transform duration-300 ${isPreTaskReasoningOpen ? 'rotate-180' : ''}`} />
            </button>
            <div 
              id={`reasoning-list-${message.id}-pretask`}
              className={`overflow-hidden transition-all duration-300 ease-in-out ${isPreTaskReasoningOpen ? 'max-h-[2000px] mt-2' : 'max-h-0'}`}
            >
              <div className="prose prose-zinc prose-invert max-w-none leading-relaxed text-zinc-400/90 text-base bg-zinc-800/50 p-4 rounded-xl">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {preTaskReasoning}
                  </ReactMarkdown>
              </div>
            </div>
          </div>
        )}
        
        {preTaskContent && (
          <div className="max-w-xl w-full mb-4">
            <MarkdownContent text={preTaskContent} onDownloadFile={onDownloadFile} />
          </div>
        )}

        <div className="w-full max-w-xl bg-zinc-800/50 rounded-2xl p-4">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-700/50 gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <TaskIcon className="w-6 h-6 text-zinc-400 flex-shrink-0" />
              <h3 className="text-lg font-semibold text-zinc-200 truncate">{modelMessage.taskTitle}</h3>
            </div>
            <span className={`px-2 py-0.5 text-xs font-medium rounded-full whitespace-nowrap flex-shrink-0 ${
              modelMessage.taskStatus === 'completed' ? 'bg-green-500/20 text-green-300' : 'bg-blue-500/20 text-blue-300'
            }`}>
              {modelMessage.taskStatus === 'completed' ? 'Completed' : 'In Progress'}
            </span>
          </div>

          <div className="py-2 space-y-4">
            {reasons.length > 0 && (
              <div className="pt-2">
                <button
                  onClick={() => setIsReasoningOpen(!isReasoningOpen)}
                  className="flex items-center justify-between w-full text-sm font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <LightbulbIcon className="w-5 h-5" />
                    Reasoning
                  </span>
                  <ChevronDownIcon className={`w-5 h-5 transition-transform duration-300 ${isReasoningOpen ? 'rotate-180' : ''}`} />
                </button>
                 {isReasoningOpen && (
                   <div className="mt-2 text-base bg-zinc-900/50 p-3 rounded-xl space-y-2">
                      {reasons.map((step, index) => (
                        <MarkdownContent key={index} text={step.content} onDownloadFile={onDownloadFile} />
                      ))}
                   </div>
                 )}
              </div>
            )}
            
            {modelMessage.steps?.filter(s => s.type !== 'reason').map((step, index) => {
              switch(step.type) {
                case 'chat':
                  return <div key={index}><MarkdownContent text={step.content} onDownloadFile={onDownloadFile} /></div>;
                case 'status':
                   return <StatusUpdate key={index} content={step.content} />;
                default:
                  return null;
              }
            })}
          </div>

          {modelMessage.taskStatus === 'completed' && modelMessage.taskSummary && (
            <div className="mt-2 pt-3 border-t border-zinc-700/50">
              <p className="text-sm text-zinc-400">
                <span className="font-semibold text-zinc-300">Summary:</span> {modelMessage.taskSummary}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const currentContent = modelMessage.content[modelMessage.currentIndex];
  const totalResponses = modelMessage.content.length;
  const sources = modelMessage.sources;
  const reasoning = modelMessage.reasoning;
  const image = modelMessage.image;
  const wasImageGen = modelMessage.wasImageGen;
  const steps = modelMessage.steps;

  return (
    <div className="group flex flex-col text-lg items-start">
      <div className="max-w-xl w-full">
        <div className="min-h-[2.25rem] flex items-center mb-2 animate-fade-in">
          {isThinking && wasImageGen ? (
            <TextShimmer>Generating image...</TextShimmer>
          ) : isSearching ? (
            <TextShimmer>Searching the web...</TextShimmer>
          ) : isThinking && (!reasoning || reasoning.length === 0) ? (
            <TextShimmer>Thinking...</TextShimmer>
          ) : isStreaming && !currentContent && !image && (!steps || steps.length === 0) ? (
            <TextShimmer>Generating...</TextShimmer>
          ) : null}
        </div>

        {reasoning && reasoning.length > 0 && (
          <div className="mb-4">
            <button
              onClick={() => setIsReasoningOpen(!isReasoningOpen)}
              className="flex items-center justify-between w-full text-sm font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
              aria-expanded={isReasoningOpen}
              aria-controls={`reasoning-list-${message.id}`}
            >
              <span className="flex items-center gap-2">
                <LightbulbIcon className="w-5 h-5" />
                Reasoning
              </span>
              <ChevronDownIcon className={`w-5 h-5 transition-transform duration-300 ${isReasoningOpen ? 'rotate-180' : ''}`} />
            </button>
            <div 
              id={`reasoning-list-${message.id}`}
              className={`overflow-hidden transition-all duration-300 ease-in-out ${isReasoningOpen ? 'max-h-[2000px] mt-2' : 'max-h-0'}`}
            >
              <div className="prose prose-zinc prose-invert max-w-none leading-relaxed text-zinc-400/90 text-base bg-zinc-800/50 p-4 rounded-xl">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {reasoning}
                  </ReactMarkdown>
              </div>
            </div>
          </div>
        )}
        
        {image && <ImageViewer image={image} prompt={modelMessage.generatingPrompt} />}
        
        {(steps && steps.length > 0 && !modelMessage.isTask) ? (
          <div className="space-y-4 w-full">
            {steps.filter(s => s.type !== 'reason').map((step, index) => {
              switch (step.type) {
                case 'chat':
                  return step.content ? <MarkdownContent key={index} text={step.content} onDownloadFile={onDownloadFile} /> : null;
                case 'status':
                  return <StatusUpdate key={index} content={step.content} />;
                default:
                  return null;
              }
            })}
          </div>
        ) : (
          currentContent && <MarkdownContent text={currentContent} onDownloadFile={onDownloadFile} />
        )}

        {sources && sources.length > 0 && !isStreaming && !isSearching && !isThinking && (
          <div className="mt-4 pt-4 border-t border-zinc-700/50">
            <button
              onClick={() => setIsSourcesOpen(!isSourcesOpen)}
              className="flex items-center justify-between w-full text-sm font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
              aria-expanded={isSourcesOpen}
              aria-controls={`sources-list-${message.id}`}
            >
              <span>Sources</span>
              <ChevronDownIcon className={`w-5 h-5 transition-transform duration-300 ${isSourcesOpen ? 'rotate-180' : ''}`} />
            </button>
            <div 
              id={`sources-list-${message.id}`}
              className={`overflow-hidden transition-all duration-300 ease-in-out ${isSourcesOpen ? 'max-h-96 mt-2' : 'max-h-0'}`}
            >
              <ol className="list-decimal list-inside text-sm space-y-2">
                {sources.map((source, index) => (
                  <li key={index} className="truncate">
                    <a 
                      href={source.uri} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-zinc-400 hover:text-zinc-200 hover:underline transition-colors"
                      title={source.title}
                    >
                      {source.title || new URL(source.uri).hostname}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
      <div className="mt-2 h-6">
        {(currentContent || image || (steps && steps.length > 0)) && !isStreaming && !isSearching && !isThinking && (
          <div className="flex items-center gap-3 text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity focus-within:opacity-100">
            {totalResponses > 1 && !wasImageGen && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onSetResponseIndex?.(message.currentIndex - 1)}
                  disabled={isStreaming || message.currentIndex === 0}
                  className="p-1 rounded-md hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent"
                  aria-label="Previous response"
                >
                  <ChevronLeftIcon className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono select-none">{message.currentIndex + 1}/{totalResponses}</span>
                <button
                  onClick={() => onSetResponseIndex?.(message.currentIndex + 1)}
                  disabled={isStreaming || message.currentIndex === totalResponses - 1}
                  className="p-1 rounded-md hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent"
                  aria-label="Next response"
                >
                  <ChevronRightIcon className="w-4 h-4" />
                </button>
              </div>
            )}
            {currentContent && !wasImageGen && (
              <button
                onClick={() => handleCopy(currentContent)}
                className="flex items-center gap-1 p-1 rounded-md hover:text-zinc-300 hover:bg-zinc-800"
                aria-label={isCopied ? 'Copied to clipboard' : 'Copy message'}
              >
                {isCopied ? (
                  <>
                    <CheckIcon className="w-4 h-4 text-green-400" />
                    <span className="text-sm text-green-400">Copied</span>
                  </>
                ) : (
                  <CopyIcon className="w-4 h-4" />
                )}
              </button>
            )}
            {isLastMessage && (
              <button
                onClick={onRegenerate}
                disabled={isStreaming}
                className="flex items-center gap-1 p-1 rounded-md hover:text-zinc-300 hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent"
                aria-label="Regenerate response"
              >
                <RegenerateIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
