
import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { GoogleGenAI, GenerateContentResponse, Modality } from '@google/genai';
import { Message, UserMessage, ModelMessage, FileAttachment, Source, TaskStep, WorkspaceFile } from './types.ts';
import { ChatMessage } from './components/ChatMessage.tsx';
import { Footer } from './components/Footer.tsx';
import { ProjectArea } from './components/ProjectArea.tsx';
import { DeveloperConsole } from './components/DeveloperConsole.tsx';
import { LayoutIcon, TerminalIcon } from './components/icons.tsx';
import { SYSTEM_PROMPT } from './constants.ts';
import { workspace } from './workspace.ts';
import { logger } from './logger.ts';

const API_KEY = process.env.API_KEY;

// --- DEVELOPMENT ---
// Set to true to enable the developer console for debugging.
// This will be completely removed from the build when set to false.
const DEV_MODE = true;
// -----------------

const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

const MODEL_CONFIG = {
  model: 'gemini-2.5-flash',
  config: {
    systemInstruction: SYSTEM_PROMPT,
  },
};

// Helper to unescape string content from the model, handling \n, \", etc.
const unescapeContent = (content: string | undefined): string => {
    if (!content) return '';
    try {
        // Use JSON.parse on a quoted string to robustly handle all valid JSON escape sequences.
        return JSON.parse(`"${content}"`);
    } catch (e) {
        // Fallback for malformed strings that might come from the model stream mid-flight.
        // This is less robust but handles the most common cases without crashing.
        return content
            .replace(/\\"/g, '"')
            .replace(/\\t/g, '\t')
            .replace(/\\n/g, '\n')
            .replace(/\\\\/g, '\\');
    }
};

// Helper to convert our message format to the API's format
const toApiHistory = (messages: Message[], contextFiles: Set<string>) => {
  return messages.map(msg => {
    const role = msg.role === 'model' ? 'model' : 'user';
    const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [];

    if (msg.role === 'model' && msg.rawTaskScriptContent) {
        const modelMsg = msg as ModelMessage;
        const chatContent = modelMsg.content[modelMsg.currentIndex] || modelMsg.steps?.filter(s => s.type === 'chat' || s.type === 'status').map(s => s.content).join('\n') || '';
        const reasoning = modelMsg.reasoning || modelMsg.steps?.filter(s => s.type === 'reason').map(s => s.content).join('\n') || '';
        
        const summaryPayload: any = {};
        if (modelMsg.isTask) {
            summaryPayload.task = {
                title: modelMsg.taskTitle,
                status: modelMsg.taskStatus,
            };
            if (modelMsg.taskStatus === 'completed') {
                summaryPayload.task.summary = modelMsg.taskSummary;
            }
        } else {
            summaryPayload.tool_use_summary = "The AI used a tool to perform an action.";
        }
        
        if (reasoning) summaryPayload.reasoning = reasoning;
        if (chatContent) summaryPayload.chat_output = chatContent;

        parts.push({ text: `[PREVIOUS TOOL USE SUMMARY]\n${JSON.stringify(summaryPayload)}` });

    } else {
      let textContent: string | undefined;

      if (msg.role === 'model' && (msg as ModelMessage).isTask) {
        textContent = (msg as ModelMessage).rawTaskScriptContent;
      } else {
        textContent = msg.content[msg.currentIndex];
      }

      if (textContent) {
        parts.push({ text: textContent });
      }

      if (msg.role === 'user' && msg.filesByVersion) {
        const files = msg.filesByVersion[msg.currentIndex];
        if (files) {
          files.forEach(fileRef => {
            // Only include file content if the file is in the current active context
            if (contextFiles.has(fileRef.path)) {
              const fileData = workspace.getFile(fileRef.path);
              if (fileData) {
                parts.push({
                  inlineData: {
                    mimeType: fileData.mimeType,
                    data: fileData.content,
                  },
                });
              }
            }
          });
        }
      }
    }
    return { role, parts };
  });
};


export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [branches, setBranches] = useState<Record<string, Message[]>>({});
  const [input, setInput] = useState<string>('');
  const [contextFiles, setContextFiles] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isProjectMode, setIsProjectMode] = useState(false);
  const [isDevConsoleOpen, setIsDevConsoleOpen] = useState(false);
  const [lastStopReason, setLastStopReason] = useState<string | null>(null);
  const [workspaceFiles, setWorkspaceFiles] = useState(workspace.listAllFiles());
  
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const [footerHeight, setFooterHeight] = useState(90); // Default height to prevent initial jump
  const stopStreamingRef = useRef(false);
  const userStoppedRef = useRef(false);
  const shouldAutoScrollRef = useRef(true);

  useEffect(() => {
    const handleWorkspaceUpdate = () => {
      setWorkspaceFiles(workspace.listAllFiles());
    };
    // This is a simplified subscription. A more robust solution might use a dedicated event emitter.
    const interval = setInterval(handleWorkspaceUpdate, 500);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const chatContainer = chatContainerRef.current;
    const handleScroll = () => {
      if (!chatContainer) return;
      const { scrollTop, scrollHeight, clientHeight } = chatContainer;
      const isAtBottom = scrollHeight - clientHeight <= scrollTop + 10;
      shouldAutoScrollRef.current = isAtBottom;
    };

    if (chatContainer) {
      chatContainer.addEventListener('scroll', handleScroll, { passive: true });
    }

    return () => {
      if (chatContainer) {
        chatContainer.removeEventListener('scroll', handleScroll);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (chatContainerRef.current && shouldAutoScrollRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages, editingId, footerHeight]);
  
  useEffect(() => {
    const footerElement = footerRef.current;
    if (!footerElement) return;

    const observer = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        if (footerRef.current) {
          setFooterHeight(footerRef.current.offsetHeight);
        }
      });
    });

    observer.observe(footerElement);

    return () => observer.disconnect();
  }, []);
  
  // Consolidated useEffect for handling all agentic continuations
  useEffect(() => {
    if (isLoading || userStoppedRef.current) return;

    const lastModelMessage = messages.slice().reverse().find(m => m.role === 'model') as ModelMessage | undefined;
    if (!lastModelMessage) return;

    const shouldContinueTask = lastModelMessage.isTask && lastModelMessage.taskStatus !== 'completed';
    const shouldRerunForContext = lastStopReason === 'add_context';

    if (shouldContinueTask || shouldRerunForContext) {
      const continueStream = async () => {
        if (shouldRerunForContext) {
          // Reset the reason so we don't loop infinitely
          setLastStopReason(null);
        }
        // An empty payload continues the conversation from history.
        await streamResponse(messages, [], lastModelMessage.id);
      };
      // Use a timeout to allow the UI to update before starting the next stream.
      setTimeout(continueStream, 100);
    }
  }, [isLoading, messages, lastStopReason]);


  const parseAndProcessModelResponse = (text: string): { steps: TaskStep[], summary?: string, isComplete: boolean, contextAdd: string[], contextRemove: string[] } => {
    const steps: TaskStep[] = [];
    let summary: string | undefined;
    let isComplete = false;
    const contextAdd: string[] = [];
    const contextRemove: string[] = [];

    // This regex now supports both quoted content and markdown code blocks for edit.
    // \x60 is the hex code for ` to avoid issues with template literal syntax.
    const commandRegex = /(\$\$task\("([^"]*)"\)|(\$\$chat\("((?:[^"\\]|\\.)*)"\)\s*\$\$\$)|(\$\$reason\("((?:[^"\\]|\\.)*)"\)\s*\$\$\$)|(\$\$edit\("([^"]*)"\)\s*(?:"((?:[^"\\]|\\.)*)"|\x60\x60\x60(?:[a-zA-Z]*)?\s*\n([\s\S]*?)\n\x60\x60\x60)\s*\$\$\$)|(\$\$deepedit\("([^"]*)"(?:,\s*"((?:[^"\\]|\\.)*)")?(?:,\s*(\d+))?\)\s*(?:"((?:[^"\\]|\\.)*)"|\x60\x60\x60(?:[a-zA-Z]*)?\s*\n([\s\S]*?)\n\x60\x60\x60)\s*\$\$\$)|(\$\$mkdir\("([^"]*)"\))|(\$\$task_completed\("([^"]*)"\))|(\$\$add_context\(([^)]*)\))|(\$\$remove_context\(([^)]*)\)))/gs;

    let lastIndex = 0;
    let match;

    const parseContextArgs = (args: string) => args.split(',').map(s => s.trim().replace(/"/g, ''));

    while ((match = commandRegex.exec(text)) !== null) {
        const precedingText = text.substring(lastIndex, match.index).trim();
        if (precedingText) {
            logger.log(`[Parser] Found non-command text: "${precedingText}"`);
             precedingText.split('\n\n').filter(p => p.trim()).forEach(p => {
                steps.push({ type: 'chat', content: p });
            });
        }

        const [
            , // full match
            , taskTitle,
            , chatContent,
            , reasonContent,
            , editFilename, quotedEditContent, codeBlockEditContent,
            , deepeditFilename, deepeditFindString, deepeditLineHint, quotedDeepeditContent, codeBlockDeepeditContent,
            , mkdirPath,
            , taskSummary,
            , addContextArgs,
            , removeContextArgs
        ] = match;

        if (chatContent !== undefined) {
            logger.log(`[Parser] Parsed $$chat: "${unescapeContent(chatContent)}"`);
            steps.push({ type: 'chat', content: unescapeContent(chatContent) });
        } else if (reasonContent !== undefined) {
            logger.log(`[Parser] Parsed $$reason: "${unescapeContent(reasonContent)}"`);
            steps.push({ type: 'reason', content: unescapeContent(reasonContent) });
        } else if (editFilename !== undefined) {
            const finalContent = quotedEditContent !== undefined ? unescapeContent(quotedEditContent) : (codeBlockEditContent || '');
            logger.log(`[Parser] Parsed $$edit on "${editFilename}"`);
            workspace.setFile(editFilename, finalContent, 'text/plain');
            setContextFiles(prev => new Set(prev).add(editFilename));
            workspace.addEvent(`AI edited file: ${editFilename}`);
            steps.push({ type: 'status', content: `Updated file ${editFilename}` });
        } else if (deepeditFilename !== undefined) {
            const finalContent = quotedDeepeditContent !== undefined ? unescapeContent(quotedDeepeditContent) : (codeBlockDeepeditContent || '');
            const findString = deepeditFindString ? unescapeContent(deepeditFindString) : undefined;
            const lineHint = deepeditLineHint ? parseInt(deepeditLineHint, 10) : undefined;
            logger.log(`[Parser] Parsed $$deepedit on "${deepeditFilename}", find: "${findString}", hint: ${lineHint}`);
            workspace.deepEditFile(deepeditFilename, finalContent, findString, lineHint);
            setContextFiles(prev => new Set(prev).add(deepeditFilename));
            workspace.addEvent(`AI deep edited file: ${deepeditFilename}`);
            steps.push({ type: 'status', content: `Updated file ${deepeditFilename}` });
        } else if (mkdirPath !== undefined) {
            logger.log(`[Parser] Parsed $$mkdir: "${mkdirPath}"`);
            workspace.mkdir(mkdirPath);
            workspace.addEvent(`AI created directory: ${mkdirPath}`);
        } else if (taskSummary !== undefined) {
            summary = unescapeContent(taskSummary);
            logger.log(`[Parser] Parsed $$task_completed: "${summary}"`);
            isComplete = true;
        } else if (addContextArgs !== undefined) {
            const files = parseContextArgs(addContextArgs);
            logger.log(`[Parser] Parsed $$add_context: ${files.join(', ')}`);
            contextAdd.push(...files);
            steps.push({ type: 'status', content: `Adding ${files.join(', ')} to context.` });
        } else if (removeContextArgs !== undefined) {
            const files = parseContextArgs(removeContextArgs);
            logger.log(`[Parser] Parsed $$remove_context: ${files.join(', ')}`);
            contextRemove.push(...files);
            steps.push({ type: 'status', content: `Removing ${files.join(', ')} from context.` });
        }
        
        lastIndex = commandRegex.lastIndex;
    }
    
    const remainingText = text.substring(lastIndex);
    if (remainingText.trim()) {
      const incompleteEditMatch = remainingText.match(/^\s*\$\$edit\("([^"]*)"/);
      const incompleteDeepEditMatch = remainingText.match(/^\s*\$\$deepedit\("([^"]*)"/);
      const incompleteMkdirMatch = remainingText.match(/^\s*\$\$mkdir\("([^"]*)"/);
      const incompleteChatMatch = remainingText.match(/^\s*\$\$chat\("((?:[^"\\]|\\.)*)/);

      if (incompleteEditMatch) {
          const filename = incompleteEditMatch[1];
          steps.push({ type: 'status', content: `Editing ${filename}...` });
      } else if (incompleteDeepEditMatch) {
          const filename = incompleteDeepEditMatch[1];
          steps.push({ type: 'status', content: `Editing ${filename}...` });
      } else if (incompleteMkdirMatch) {
          const dirname = incompleteMkdirMatch[1];
          steps.push({ type: 'status', content: `Creating directory ${dirname}...` });
      } else if (incompleteChatMatch) {
          const content = unescapeContent(incompleteChatMatch[1]);
          steps.push({ type: 'chat', content });
      } else {
          logger.log(`[Parser] Found trailing non-command text: "${remainingText.trim()}"`);
          remainingText.trim().split('\n\n').filter(p => p.trim()).forEach(p => {
              steps.push({ type: 'chat', content: p });
          });
      }
    }
    
    return { steps, summary, isComplete, contextAdd, contextRemove };
};


  const streamResponse = async (
    history: Message[],
    promptPayload: ({ text: string } | { inlineData: { data: string; mimeType: string; }})[],
    messageIdToUpdate?: string,
    useWebSearch?: boolean,
    useThinking?: boolean
  ) => {
    if (!ai) return;
    
    setIsLoading(true);
    logger.clear();
    logger.log('--- New Response Stream ---');
    
    const modelMessageId = messageIdToUpdate || crypto.randomUUID();
    
    const messageToUpdate = history.find(m => m.id === modelMessageId);
    const initialRawTaskContent = (messageToUpdate?.role === 'model' && (messageToUpdate as ModelMessage).isTask)
        ? (messageToUpdate as ModelMessage).rawTaskScriptContent || ''
        : '';
    let isTaskMode = !!initialRawTaskContent;

    const apiHistory = toApiHistory(history, contextFiles);
    // Note: The shared context now shows all files, but only files in `contextFiles` have their content sent.
    const sharedContextContent = workspace.generateSharedContext();
    const contextPart = { text: `This is the current state of your workspace:\n\`\`\`json\n${sharedContextContent}\n\`\`\`` };
    const fullPayload = [...promptPayload, contextPart];
    
    logger.log(`[API] Sending request with ${apiHistory.length} history messages and ${contextFiles.size} files in context.`);

    try {
      const config: any = { ...MODEL_CONFIG.config };

      if (useWebSearch) {
        config.tools = [{googleSearch: {}}];
      }
      if (useThinking) {
        // Max budget for 2.5-pro
        config.thinkingConfig = { thinkingBudget: 32768 };
      }
      
      const stream = await ai.models.generateContentStream({
        model: MODEL_CONFIG.model,
        contents: [...apiHistory, { role: 'user', parts: fullPayload }],
        config: config,
      });

      let newContentFromThisStream = '';
      let accumulatedSources: Source[] = [];

      for await (const chunk of stream) {
        if (stopStreamingRef.current) break;
        
        logger.stream(`[Stream] Raw chunk: "${chunk.text}"`);
        newContentFromThisStream += chunk.text;

        const fullScriptContent = initialRawTaskContent + newContentFromThisStream;
        
        const chunkSources = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks
          ?.map((c: any) => ({
            title: c.web?.title || c.web?.uri || 'Source',
            uri: c.web?.uri,
          }))
          .filter((s: any) => s.uri) || [];

        if (chunkSources.length > 0) {
          const newSources = chunkSources.filter((cs: Source) => 
            !accumulatedSources.some(as => as.uri === cs.uri)
          );
          accumulatedSources = [...accumulatedSources, ...newSources];
        }
        
        const taskMatch = fullScriptContent.match(/\$\$task\("([^"]*)"\)/);

        if (taskMatch && !isTaskMode) {
          isTaskMode = true;
          const preTaskText = fullScriptContent.substring(0, taskMatch.index).trim();
          const taskTitle = taskMatch[1];
          logger.log(`[Mode] Switched to Task Mode. Title: "${taskTitle}"`);

          const { steps: preTaskSteps } = parseAndProcessModelResponse(preTaskText);
          const preTaskChat = preTaskSteps.filter(s => s.type === 'chat').map(s => s.content).join('\n\n');
          const preTaskReasoning = preTaskSteps.filter(s => s.type === 'reason').map(s => s.content).join('\n\n');
          
          setMessages(prev => {
            const existing = prev.find(m => m.id === modelMessageId);
            if (existing) {
              return prev.map(msg => {
                if (msg.id === modelMessageId && msg.role === 'model') {
                  return {
                    ...msg,
                    isTask: true,
                    taskTitle,
                    taskStatus: 'active',
                    content: [preTaskChat],
                    reasoning: preTaskReasoning,
                    rawTaskScriptContent: fullScriptContent,
                  } as ModelMessage;
                }
                return msg;
              });
            }
            return prev;
          });
        }
        
        const contentToParse = isTaskMode ? fullScriptContent : newContentFromThisStream;
        const { steps, summary, isComplete, contextAdd, contextRemove } = parseAndProcessModelResponse(contentToParse);

        if (contextAdd.length > 0 || contextRemove.length > 0) {
          setContextFiles(prev => {
            const newSet = new Set(prev);
            contextAdd.forEach(file => newSet.add(file));
            contextRemove.forEach(file => newSet.delete(file));
            return newSet;
          });

          // If AI adds context, stop this stream and trigger a re-run
          if (contextAdd.length > 0) {
            logger.log(`[Continuation] Triggering re-run due to $$add_context.`);
            setLastStopReason('add_context');
            stopStreamingRef.current = true;
            break;
          }
        }

        const chatContent = steps.filter(s => s.type === 'chat' || s.type === 'status').map(s => s.content).join('\n\n');
        const reasoningContent = steps.filter(s => s.type === 'reason').map(s => s.content).join('\n\n');

        setMessages(prev => {
          const existing = prev.find(m => m.id === modelMessageId);
          if (existing) {
            return prev.map(msg => {
              if (msg.id === modelMessageId && msg.role === 'model') {
                const updatedMsg = { ...msg } as ModelMessage;
                
                if (accumulatedSources.length > 0) {
                  updatedMsg.sources = accumulatedSources;
                }
                
                if (isTaskMode) {
                  updatedMsg.steps = steps;
                  updatedMsg.taskStatus = isComplete ? 'completed' : 'active';
                  updatedMsg.taskSummary = summary;
                  updatedMsg.rawTaskScriptContent = fullScriptContent;
                } else {
                  updatedMsg.content = [chatContent];
                  updatedMsg.reasoning = reasoningContent;
                  // For standalone tool usage, we also store the raw script
                  if (chatContent !== fullScriptContent) {
                      updatedMsg.rawTaskScriptContent = fullScriptContent;
                  }
                }
                
                return updatedMsg;
              }
              return msg;
            });
          } else {
              const modelMessage: ModelMessage = {
                  id: modelMessageId,
                  role: 'model',
                  content: [chatContent],
                  currentIndex: 0,
                  reasoning: reasoningContent,
                  rawTaskScriptContent: (chatContent !== newContentFromThisStream) ? newContentFromThisStream : undefined,
                  wasWebSearch: useWebSearch,
                  wasThinking: useThinking,
                  sources: accumulatedSources.length > 0 ? accumulatedSources : undefined,
              };
              return [...prev, modelMessage];
          }
        });
      }

    } catch (error) {
      console.error("Error during streaming:", error);
      logger.error(`[Stream] Error: ${error}`);
      setMessages(prev => {
        const finalMessages = [...prev];
        const messageIndex = finalMessages.findIndex(m => m.id === modelMessageId);
        if (messageIndex > -1) {
          finalMessages[messageIndex] = {
            ...finalMessages[messageIndex],
            role: 'model',
            content: ['Sorry, an error occurred while generating the response.'],
          } as ModelMessage;
          return finalMessages;
        }
        const errorMessage: ModelMessage = { 
          id: modelMessageId, 
          role: 'model', 
          content: ['Sorry, an error occurred.'], 
          currentIndex: 0 
        };
        return [...prev, errorMessage];
      });
    } finally {
      setIsLoading(false);
      setIsSearching(false);
      setIsThinking(false);
      stopStreamingRef.current = false;
      logger.log('--- Response Stream Ended ---');

      setMessages(prev => {
        const finalMessages = [...prev];
        const messageIndex = finalMessages.findIndex(m => m.id === modelMessageId);
        
        if (messageIndex > -1) {
          const modelMsg = finalMessages[messageIndex] as ModelMessage;
          
          const isEmpty = 
            (!modelMsg.content || modelMsg.content.every(c => !c?.trim())) &&
            !modelMsg.reasoning &&
            (!modelMsg.steps || modelMsg.steps.length === 0) &&
            !modelMsg.image &&
            !modelMsg.sources &&
            !modelMsg.taskSummary;
            
          if (isEmpty) {
            finalMessages[messageIndex] = {
              ...modelMsg,
              content: ['Sorry, I was unable to generate a response. Please try regenerating or modifying your prompt.'],
            };
            return finalMessages;
          }
        }
        
        return prev;
      });
    }
  };

  const handleGenerateImage = async (prompt: string, messageToUpdateId?: string) => {
    if (!ai) return;

    userStoppedRef.current = false;
    setIsLoading(true);
    setIsThinking(true);
    stopStreamingRef.current = false;

    let modelMessageId = messageToUpdateId;
    
    if (!modelMessageId) {
        const userMessage: UserMessage = {
          id: crypto.randomUUID(),
          role: 'user',
          content: [prompt],
          currentIndex: 0,
        };
        setMessages(prev => [...prev, userMessage]);

        const newModelMessageId = crypto.randomUUID();
        const modelMessage: ModelMessage = {
          id: newModelMessageId,
          role: 'model',
          content: [''],
          currentIndex: 0,
          wasImageGen: true,
          generatingPrompt: prompt,
        };
        setMessages(prev => [...prev, modelMessage]);
        modelMessageId = newModelMessageId;
    }
    
    setInput('');
    
    try {
      const response: GenerateContentResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts: [{ text: prompt }] },
        config: {
            responseModalities: [Modality.IMAGE],
        },
      });

      const part = response.candidates?.[0]?.content?.parts[0];
      if (part && part.inlineData) {
        const { data, mimeType } = part.inlineData;
        const filename = `image-${Date.now()}.${mimeType.split('/')[1] || 'png'}`;
        workspace.setFile(filename, data, mimeType);
        setContextFiles(prev => new Set(prev).add(filename));
        workspace.addEvent(`AI generated image: ${filename}`);

        setMessages(prev => prev.map(msg =>
          msg.id === modelMessageId
            ? { ...msg, image: { path: filename, mimeType: mimeType }, content: [''] }
            : msg
        ));
      } else {
        throw new Error('No image data received from API.');
      }
    } catch (error) {
      console.error("Error generating image:", error);
      setMessages(prev => prev.map(msg =>
        msg.id === modelMessageId
          ? { ...msg, content: ['Sorry, I could not generate an image. Please try another prompt.'], image: undefined }
          : msg
      ));
    } finally {
      setIsLoading(false);
      setIsThinking(false);
      stopStreamingRef.current = false;
    }
  };
  
  const handleSendMessage = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    
    userStoppedRef.current = false;
    shouldAutoScrollRef.current = true;
    
    let currentInput = input.trim();
    if (!currentInput) return;

    // --- Tool & File Parsing ---
    let useWebSearch = false;
    let useThinking = false;
    const toolRegex = /^\/(\S+)/;
    const toolMatch = currentInput.match(toolRegex);

    if (toolMatch) {
      const tool = toolMatch[1];
      currentInput = currentInput.replace(toolRegex, '').trim();
      
      if (tool === 'image-gen' || tool === 'image') {
        await handleGenerateImage(currentInput);
        return;
      }
      if (tool === 'web-search' || tool === 'browse') {
        useWebSearch = true;
      }
      if (tool === 'think-deep' || tool === 'think') {
        useThinking = true;
      }
    }

    const fileRegex = /@(\S+)/g;
    const fileMatches = [...currentInput.matchAll(fileRegex)];
    const referencedFiles: WorkspaceFile[] = fileMatches.map(match => {
        const path = match[1];
        return { name: path.split('/').pop() || path, path };
    });

    if (useWebSearch) setIsSearching(true);
    if (useThinking) setIsThinking(true);

    stopStreamingRef.current = false;

    const userMessage: UserMessage = { 
      id: crypto.randomUUID(),
      role: 'user', 
      content: [input], // Store original input with commands for editing
      currentIndex: 0,
      filesByVersion: referencedFiles.length > 0 ? { 0: referencedFiles } : undefined,
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    
    const messagePayload: ({ text: string } | { inlineData: { data: string; mimeType: string; }})[] = [];
    if (currentInput.trim()) {
      messagePayload.push({ text: currentInput.trim() });
    }
    
    // Add file data for referenced files that are also in context
    referencedFiles.forEach(fileRef => {
        if (contextFiles.has(fileRef.path)) {
            const fileData = workspace.getFile(fileRef.path);
            if (fileData) {
                messagePayload.push({
                    inlineData: { data: fileData.content, mimeType: fileData.mimeType }
                });
            }
        }
    });

    const placeholderMessage: ModelMessage = {
      id: crypto.randomUUID(),
      role: 'model',
      content: [''],
      currentIndex: 0,
      wasWebSearch: useWebSearch,
      wasThinking: useThinking,
    };
    setMessages(prev => [...prev, placeholderMessage]);

    await streamResponse(newMessages, messagePayload, placeholderMessage.id, useWebSearch, useThinking);

  }, [input, isLoading, messages, contextFiles]);

  const handleRegenerate = useCallback(async () => {
    if (isLoading) return;

    userStoppedRef.current = false;
    stopStreamingRef.current = false;
    shouldAutoScrollRef.current = true;

    let lastModelMessageIndex = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'model') {
        lastModelMessageIndex = i;
        break;
      }
    }

    if (lastModelMessageIndex < 1) return;

    const lastModelMessage = messages[lastModelMessageIndex] as ModelMessage;
    const lastUserMessage = messages[lastModelMessageIndex - 1] as UserMessage;
    
    const useWebSearch = lastModelMessage.wasWebSearch;
    const useThinking = lastModelMessage.wasThinking;

    if (!lastUserMessage) {
        setIsLoading(false);
        return;
    }
    
    const originalInput = lastUserMessage.content[lastUserMessage.currentIndex];
    const toolRegex = /^\/(\S+)/;
    const toolMatch = originalInput.match(toolRegex);
    const promptWithoutTool = toolMatch ? originalInput.replace(toolRegex, '').trim() : originalInput;

    if (lastModelMessage.wasImageGen) {
      setMessages(prev => prev.map(msg => 
        msg.id === lastModelMessage.id 
          ? { ...msg, image: undefined, content: [''] }
          : msg
      ));
      await handleGenerateImage(promptWithoutTool, lastModelMessage.id);
      return;
    }

    if (useWebSearch) setIsSearching(true);
    if (useThinking) setIsThinking(true);

    const placeholderMessage: ModelMessage = {
      id: lastModelMessage.id,
      role: 'model',
      content: [''],
      currentIndex: 0,
      wasWebSearch: useWebSearch,
      wasThinking: useThinking,
    };
    const historyForApi = messages.slice(0, lastModelMessageIndex);
    setMessages([...historyForApi, placeholderMessage]);


    const currentFiles = lastUserMessage.filesByVersion?.[lastUserMessage.currentIndex] || [];
    const messagePayload: ({ text: string } | { inlineData: { data: string; mimeType: string; }})[] = [];
    if (promptWithoutTool) {
      messagePayload.push({ text: promptWithoutTool });
    }
    currentFiles.forEach(fileRef => {
        if (contextFiles.has(fileRef.path)) {
            const fileData = workspace.getFile(fileRef.path);
            if (fileData) {
                messagePayload.push({
                    inlineData: { data: fileData.content, mimeType: fileData.mimeType }
                });
            }
        }
    });
    
    await streamResponse(historyForApi, messagePayload, lastModelMessage.id, useWebSearch, useThinking);

  }, [isLoading, messages, contextFiles]);
  
  const handleSetResponseIndex = (messageIndex: number, newResponseIndex: number) => {
    setMessages(prev => {
      const newMessages = [...prev];
      const message = newMessages[messageIndex] as ModelMessage;
      const clampedIndex = Math.max(0, Math.min(newResponseIndex, message.content.length - 1));
      message.currentIndex = clampedIndex;
      return newMessages;
    });
  };

  const handleSwitchBranch = (messageId: string, newIndex: number) => {
    const messageIndex = messages.findIndex(m => m.id === messageId);
    if (messageIndex === -1) return;
    
    const userMessage = messages[messageIndex] as UserMessage;
    const oldIndex = userMessage.currentIndex;

    const currentTail = messages.slice(messageIndex + 1);
    if (currentTail.length > 0) {
      setBranches(prev => ({ ...prev, [`${messageId}-${oldIndex}`]: currentTail }));
    }

    const updatedUserMessage = { ...userMessage, currentIndex: newIndex };
    const messagesPrefix = messages.slice(0, messageIndex);

    const newBranchKey = `${messageId}-${newIndex}`;
    const newTail = branches[newBranchKey] || [];

    const newMessages = [...messagesPrefix, updatedUserMessage, ...newTail];
    setMessages(newMessages);
  };

  const handleConfirmEdit = async (messageId: string, newContent: string) => {
    setEditingId(null);
    if (isLoading) return;

    userStoppedRef.current = false;
    shouldAutoScrollRef.current = true;

    const messageIndex = messages.findIndex(m => m.id === messageId);
    if (messageIndex === -1) return;

    const userMessage = messages[messageIndex] as UserMessage;
    const originalContent = userMessage.content[userMessage.currentIndex];
    
    if (originalContent === newContent) return;

    stopStreamingRef.current = false;

    const oldContentIndex = userMessage.currentIndex;
    const branchKey = `${userMessage.id}-${oldContentIndex}`;
    const tail = messages.slice(messageIndex + 1);
    if (tail.length > 0) {
      setBranches(prev => ({ ...prev, [branchKey]: tail }));
    }

    const updatedContent = [...userMessage.content, newContent];
    const newContentIndex = updatedContent.length - 1;

    // --- Reparse files from the new content ---
    const fileRegex = /@(\S+)/g;
    const fileMatches = [...newContent.matchAll(fileRegex)];
    const referencedFiles: WorkspaceFile[] = fileMatches.map(match => {
        const path = match[1];
        return { name: path.split('/').pop() || path, path };
    });

    const updatedFilesByVersion = { ...(userMessage.filesByVersion || {}) };
    if (referencedFiles.length > 0) {
      updatedFilesByVersion[newContentIndex] = referencedFiles;
    }

    const updatedUserMessage: UserMessage = {
      ...userMessage,
      content: updatedContent,
      currentIndex: newContentIndex,
      filesByVersion: updatedFilesByVersion,
    };
    
    const messagesForApi = messages.slice(0, messageIndex);
    const newMessagesState = [...messagesForApi, updatedUserMessage];
    setMessages(newMessagesState);

    // --- Re-parse tools and files for the API call ---
    let useWebSearch = false;
    let useThinking = false;
    let promptForApi = newContent.trim();
    const toolRegex = /^\/(\S+)/;
    const toolMatch = promptForApi.match(toolRegex);

    if (toolMatch) {
      const tool = toolMatch[1];
      promptForApi = promptForApi.replace(toolRegex, '').trim();
      if (tool === 'web-search' || tool === 'browse') useWebSearch = true;
      if (tool === 'think-deep' || tool === 'think') useThinking = true;
      // Image gen is handled separately and shouldn't be triggered from edit.
    }

    const messagePayload: ({ text: string } | { inlineData: { data: string; mimeType: string; }})[] = [];
    if (promptForApi) {
      messagePayload.push({ text: promptForApi });
    }
    referencedFiles.forEach(fileRef => {
        if (contextFiles.has(fileRef.path)) {
            const fileData = workspace.getFile(fileRef.path);
            if (fileData) {
                messagePayload.push({
                    inlineData: { data: fileData.content, mimeType: fileData.mimeType }
                });
            }
        }
    });

    const placeholderMessage: ModelMessage = {
      id: crypto.randomUUID(),
      role: 'model',
      content: [''],
      currentIndex: 0,
      wasWebSearch: useWebSearch,
      wasThinking: useThinking,
    };
    setMessages(prev => [...prev, placeholderMessage]);

    await streamResponse(newMessagesState, messagePayload, placeholderMessage.id, useWebSearch, useThinking);
  };

  const handleStopStreaming = () => {
    stopStreamingRef.current = true;
    userStoppedRef.current = true;
  };

  const handleFilesUploaded = useCallback((uploadedFiles: FileAttachment[]) => {
    let mentions = '';
    const newContextFiles = new Set(contextFiles);
    uploadedFiles.forEach(file => {
      // For simplicity, we use the original filename. A more robust system
      // might check for collisions and rename.
      const path = file.name;
      workspace.setFile(path, file.data, file.type);
      workspace.addEvent(`User uploaded file: ${path}`);
      newContextFiles.add(path);
      mentions += ` @${path}`;
    });
    setContextFiles(newContextFiles);
    setInput(prev => prev + mentions + ' ');
  }, [contextFiles]);

  const handleContextChange = useCallback((filePath: string, inContext: boolean) => {
    const wasInContext = contextFiles.has(filePath);

    setContextFiles(prev => {
      const newSet = new Set(prev);
      if (inContext) {
        newSet.add(filePath);
      } else {
        newSet.delete(filePath);
      }
      return newSet;
    });

    // If a user explicitly adds a file to context, reference it in the input.
    if (inContext && !wasInContext) {
        setInput(prevInput => {
            const mention = `@${filePath}`;
            const mentionRegex = new RegExp(`@${filePath.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}(\\s|$)`);
            if (mentionRegex.test(prevInput)) {
                return prevInput; // Already mentioned
            }
            return (prevInput.trim() + ` ${mention}`).trim() + ' ';
        });
    }
  }, [contextFiles]);
  
  if (!API_KEY) {
    return (
      <div className="flex items-center justify-center h-screen bg-zinc-900 text-zinc-100">
        <div className="text-center p-8 bg-zinc-800 rounded-2xl">
          <h1 className="text-2xl font-bold mb-4">API Key Not Found</h1>
          <p className="text-zinc-400">Please set your API_KEY environment variable to use this application.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-zinc-900 text-zinc-100 h-screen p-0 md:p-4">
      {DEV_MODE && (
        <button
          onClick={() => setIsDevConsoleOpen(prev => !prev)}
          className="fixed top-4 left-4 z-50 p-2 bg-zinc-800/60 backdrop-blur-md border border-zinc-700/50 rounded-full text-zinc-400 hover:text-zinc-100 hover:bg-zinc-700 transition-colors"
          aria-label="Toggle Developer Console"
        >
          <TerminalIcon className="w-5 h-5" />
        </button>
      )}
       {DEV_MODE && isDevConsoleOpen && (
        <DeveloperConsole
          isOpen={isDevConsoleOpen}
          onClose={() => setIsDevConsoleOpen(false)}
          messages={messages}
          workspace={workspace}
          onSelectPrompt={setInput}
        />
      )}
      <button
        onClick={() => setIsProjectMode(prev => !prev)}
        className="fixed top-4 right-4 z-50 p-2 bg-zinc-800/60 backdrop-blur-md border border-zinc-700/50 rounded-full text-zinc-400 hover:text-zinc-100 hover:bg-zinc-700 transition-colors"
        aria-label={isProjectMode ? "Exit Project Mode" : "Enter Project Mode"}
      >
        <LayoutIcon className="w-5 h-5" />
      </button>

      <div className={`
        relative h-full w-full mx-auto transition-all duration-500 ease-in-out
        ${isProjectMode ? 'max-w-full' : 'max-w-3xl'}
      `}>
        <div className="relative h-full w-full flex">
          <div className={`
            relative h-full transition-all duration-500 ease-in-out
            ${isProjectMode 
              ? 'w-full md:w-[440px] md:flex-shrink-0' 
              : 'w-full'
            }
            ${isProjectMode && 'max-md:hidden'}
          `}>
            <div className={`
              relative h-full w-full transition-colors duration-500 ease-in-out
              ${isProjectMode ? 'bg-zinc-800/40 rounded-2xl' : ''}
            `}>
              <div 
                ref={chatContainerRef} 
                className={`h-full overflow-y-auto p-6 md:p-8 space-y-8`}
                style={{ paddingBottom: `${footerHeight + 40}px` }}
              >
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full">
                    <div className="text-center">
                      <h1 className="text-4xl font-bold text-zinc-300">Minimal Chat</h1>
                      <p className="text-zinc-500 mt-2">Start a conversation by typing or uploading a file below.</p>
                    </div>
                  </div>
                ) : (
                  messages.map((msg, index) => (
                    <ChatMessage
                      key={msg.id}
                      message={msg}
                      isStreaming={isLoading && index === messages.length - 1}
                      isSearching={isSearching && index === messages.length - 1}
                      isThinking={isThinking && index === messages.length - 1}
                      isLastMessage={index === messages.length - 1}
                      isEditing={editingId === msg.id}
                      onStartEdit={() => setEditingId(msg.id)}
                      onCancelEdit={() => setEditingId(null)}
                      onConfirmEdit={handleConfirmEdit}
                      onRegenerate={handleRegenerate}
                      onSetResponseIndex={(newIndex) => handleSetResponseIndex(index, newIndex)}
                      onSwitchBranch={handleSwitchBranch}
                      onDownloadFile={workspace.downloadFile}
                    />
                  ))
                )}
              </div>
            
              <Footer
                ref={footerRef}
                input={input}
                setInput={setInput}
                onSendMessage={handleSendMessage}
                isLoading={isLoading}
                onStopStreaming={handleStopStreaming}
                onFilesUploaded={handleFilesUploaded}
                contextFiles={contextFiles}
                onContextChange={handleContextChange}
                workspaceFilePaths={workspaceFiles.map(f => f.path)}
              />
            </div>
          </div>

          <div className={`
            h-full bg-zinc-800/40 rounded-2xl transition-all duration-500 ease-in-out overflow-hidden
            max-md:w-full max-md:h-full max-md:absolute max-md:top-0 max-md:left-0
            ${isProjectMode 
              ? 'flex-grow opacity-100 md:ml-4' 
              : 'w-0 opacity-0 pointer-events-none md:ml-0'
            }
          `}>
            <ProjectArea />
          </div>
        </div>
      </div>
    </div>
  );
}
