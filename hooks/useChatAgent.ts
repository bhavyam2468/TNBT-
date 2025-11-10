import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { GoogleGenAI, GenerateContentResponse, Modality } from '@google/genai';
import { Message, UserMessage, ModelMessage, FileAttachment, Source, WorkspaceFile } from '../types.ts';
import { SYSTEM_PROMPT } from '../constants.ts';
import { workspace } from '../workspace.ts';
import { logger } from '../logger.ts';
import { toApiHistory } from '../agent/history.ts';
import { parseAndProcessModelResponse } from '../agent/parser.ts';

const API_KEY = process.env.API_KEY;

const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

const MODEL_CONFIG = {
  model: 'gemini-2.5-flash',
  config: {
    systemInstruction: SYSTEM_PROMPT,
  },
};

export const useChatAgent = () => {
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

  const streamResponse = useCallback(async (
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
        const { steps, summary, isComplete, contextAdd, contextRemove, editedFiles } = parseAndProcessModelResponse(contentToParse);

        if (contextAdd.length > 0 || contextRemove.length > 0 || editedFiles.length > 0) {
          setContextFiles(prev => {
            const newSet = new Set(prev);
            contextAdd.forEach(file => newSet.add(file));
            contextRemove.forEach(file => newSet.delete(file));
            editedFiles.forEach(file => newSet.add(file));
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

        const chatSteps = steps.filter(s => s.type === 'chat');
        const reasoningSteps = steps.filter(s => s.type === 'reason');
        const chatContent = chatSteps.map(s => s.content).join('\n\n');
        const reasoningContent = reasoningSteps.map(s => s.content).join('\n\n');

        setMessages(prev => {
          const existing = prev.find(m => m.id === modelMessageId);
          if (existing) {
            return prev.map(msg => {
              if (msg.id === modelMessageId && msg.role === 'model') {
                const updatedMsg = { ...msg } as ModelMessage;
                
                if (accumulatedSources.length > 0) {
                  updatedMsg.sources = accumulatedSources;
                }
                
                updatedMsg.steps = steps; // Always pass the full steps array

                if (isTaskMode) {
                  updatedMsg.taskStatus = isComplete ? 'completed' : 'active';
                  updatedMsg.taskSummary = summary;
                  updatedMsg.rawTaskScriptContent = fullScriptContent;
                } else {
                  updatedMsg.content = [chatContent]; // Only chat content
                  updatedMsg.reasoning = reasoningContent;
                  // For standalone tool usage, we also store the raw script if it contains commands
                  if (contentToParse.includes('$$')) {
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
                  steps: steps, // Pass full steps
                  rawTaskScriptContent: (newContentFromThisStream.includes('$$')) ? newContentFromThisStream : undefined,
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
      logger.log('--- Response Stream Ended ---');

      setMessages(prev => {
        const finalMessages = [...prev];
        const messageIndex = finalMessages.findIndex(m => m.id === modelMessageId);
        
        if (messageIndex > -1) {
          const modelMsg = finalMessages[messageIndex] as ModelMessage;

          if (userStoppedRef.current) {
            const hasContent = (modelMsg.content && modelMsg.content.some(c => c?.trim())) || modelMsg.steps?.length > 0 || modelMsg.image || modelMsg.reasoning || modelMsg.sources || modelMsg.taskSummary;
             if (!hasContent) {
               finalMessages[messageIndex] = {
                 ...modelMsg,
                 content: ['Generation stopped.'],
               };
             }
             return finalMessages;
          }
          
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
  }, [contextFiles]);
  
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
  }, [isLoading, messages, lastStopReason, streamResponse]);

  const handleGenerateImage = useCallback(async (prompt: string, messageToUpdateId?: string) => {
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

      if (userStoppedRef.current) {
        setMessages(prev => prev.map(msg =>
         msg.id === modelMessageId
           ? { ...msg, content: ['Image generation stopped.'], image: undefined, generatingPrompt: undefined }
           : msg
       ));
       return;
     }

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
      if (!userStoppedRef.current) {
        console.error("Error generating image:", error);
        setMessages(prev => prev.map(msg =>
          msg.id === modelMessageId
            ? { ...msg, content: ['Sorry, I could not generate an image. Please try another prompt.'], image: undefined }
            : msg
        ));
      }
    } finally {
      setIsLoading(false);
      setIsThinking(false);
    }
  }, []);
  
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

  }, [input, isLoading, messages, contextFiles, handleGenerateImage, streamResponse]);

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

  }, [isLoading, messages, contextFiles, handleGenerateImage, streamResponse]);
  
  const handleSetResponseIndex = useCallback((messageIndex: number, newResponseIndex: number) => {
    setMessages(prev => {
      const newMessages = [...prev];
      const message = newMessages[messageIndex] as ModelMessage;
      const clampedIndex = Math.max(0, Math.min(newResponseIndex, message.content.length - 1));
      message.currentIndex = clampedIndex;
      return newMessages;
    });
  }, []);

  const handleSwitchBranch = useCallback((messageId: string, newIndex: number) => {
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
  }, [messages, branches]);

  const handleConfirmEdit = useCallback(async (messageId: string, newContent: string) => {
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
  }, [isLoading, messages, contextFiles, streamResponse]);

  const handleStopStreaming = useCallback(() => {
    stopStreamingRef.current = true;
    userStoppedRef.current = true;
    setIsLoading(false);
    setIsSearching(false);
    setIsThinking(false);
  }, []);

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

  return {
    messages,
    input,
    setInput,
    isLoading,
    isSearching,
    isThinking,
    editingId,
    setEditingId,
    isProjectMode,
    setIsProjectMode,
    isDevConsoleOpen,
    setIsDevConsoleOpen,
    contextFiles,
    workspaceFiles,
    chatContainerRef,
    footerRef,
    footerHeight,
    handleSendMessage,
    handleRegenerate,
    handleConfirmEdit,
    handleStopStreaming,
    handleSetResponseIndex,
    handleSwitchBranch,
    handleFilesUploaded,
    handleContextChange,
    isApiKeyMissing: !API_KEY,
  };
};
