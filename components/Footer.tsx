import React, { useRef, forwardRef, useState, useEffect, useMemo } from 'react';
import { FileAttachment } from '../types';
import { SendIcon, StopIcon, PaperclipIcon, CloseIcon, FileIcon, GlobeIcon, LightbulbIcon, PlusIcon, ImageIcon, ChevronRightIcon } from './icons';

const readFileAsBase64 = (file: File): Promise<FileAttachment> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const data = result.split(',')[1];
      resolve({ name: file.name, type: file.type, data });
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
};

interface FooterProps {
  input: string;
  setInput: (value: string) => void;
  onSendMessage: (e: React.FormEvent) => void;
  isLoading: boolean;
  onStopStreaming: () => void;
  onFilesUploaded: (files: FileAttachment[]) => void;
  contextFiles: Set<string>;
  onContextChange: (filePath: string, inContext: boolean) => void;
  workspaceFilePaths: string[];
}

export const Footer = forwardRef<HTMLDivElement, FooterProps>(({
  input,
  setInput,
  onSendMessage,
  isLoading,
  onStopStreaming,
  onFilesUploaded,
  contextFiles,
  onContextChange,
  workspaceFilePaths,
}, ref) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const plusButtonRef = useRef<HTMLButtonElement>(null);
  
  const [menuState, setMenuState] = useState<{
    isOpen: boolean;
    mode: 'main' | 'context' | 'tools-search' | 'files-search';
    query: string;
    activeIndex: number;
  }>({ isOpen: false, mode: 'main', query: '', activeIndex: 0 });

  const tools = [
      { id: 'manage-context', label: 'Manage context', icon: PaperclipIcon, hasSubMenu: true },
      { id: 'image-gen', label: 'Generate image', command: '/image-gen', icon: ImageIcon },
      { id: 'web-search', label: 'Browse web', command: '/web-search', icon: GlobeIcon },
      { id: 'think-deep', label: 'Think deep', command: '/think-deep', icon: LightbulbIcon },
  ];

  const filteredTools = useMemo(() => {
    if (menuState.mode !== 'tools-search') return [];
    return tools.filter(tool => 
      !tool.hasSubMenu && tool.label.toLowerCase().includes(menuState.query.toLowerCase())
    );
  }, [menuState.mode, menuState.query]);
  
  const filteredFiles = useMemo(() => {
    if (menuState.mode !== 'files-search') return [];
    return workspaceFilePaths.filter(path => path.toLowerCase().includes(menuState.query.toLowerCase()));
  }, [menuState.mode, menuState.query, workspaceFilePaths]);


  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuRef.current && !menuRef.current.contains(event.target as Node) &&
        plusButtonRef.current && !plusButtonRef.current.contains(event.target as Node)
      ) {
        setMenuState(prev => ({ ...prev, isOpen: false }));
      }
    };
    if (menuState.isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuState.isOpen]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea && !input) {
      textarea.style.height = 'auto';
    }
  }, [input]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const newFiles = await Promise.all(
      Array.from(e.target.files).map((file: File) => readFileAsBase64(file))
    );
    onFilesUploaded(newFiles);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setMenuState({ isOpen: false, mode: 'main', query: '', activeIndex: 0 });
  };
  
  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setInput(value);
    e.target.style.height = 'auto';
    e.target.style.height = `${e.target.scrollHeight}px`;

    const cursorPosition = e.target.selectionStart;
    const textBeforeCursor = value.substring(0, cursorPosition);
    const slashMatch = textBeforeCursor.match(/(?:\s|^)\/(\w*)$/);
    const atMatch = textBeforeCursor.match(/(?:\s|^)@(\S*)$/);

    if (slashMatch) {
      setMenuState({ isOpen: true, mode: 'tools-search', query: slashMatch[1], activeIndex: 0 });
    } else if (atMatch) {
      setMenuState({ isOpen: true, mode: 'files-search', query: atMatch[1], activeIndex: 0 });
    } else if (menuState.isOpen) {
      setMenuState(prev => ({...prev, isOpen: false}));
    }
  };

  const applyMention = (textToInsert: string, triggerRegex: RegExp) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const cursorPosition = textarea.selectionStart;
    const textBeforeCursor = input.substring(0, cursorPosition);
    const match = textBeforeCursor.match(triggerRegex);
    
    if (match) {
        const startIndex = match.index || 0;
        const newText = 
            input.substring(0, startIndex) + 
            textToInsert + 
            " " + 
            input.substring(cursorPosition);
        
        setInput(newText);
        
        // Move cursor after the inserted text
        setTimeout(() => {
          textarea.focus();
          textarea.selectionStart = textarea.selectionEnd = startIndex + textToInsert.length + 1;
        }, 0);
    }
    setMenuState({ isOpen: false, mode: 'main', query: '', activeIndex: 0 });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (menuState.isOpen) {
        const items = menuState.mode === 'tools-search' ? filteredTools : filteredFiles;
        if (['ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(e.key)) {
            e.preventDefault();
            if (e.key === 'ArrowUp') {
                setMenuState(p => ({ ...p, activeIndex: (p.activeIndex - 1 + items.length) % items.length }));
            } else if (e.key === 'ArrowDown') {
                setMenuState(p => ({ ...p, activeIndex: (p.activeIndex + 1) % items.length }));
            } else if (e.key === 'Enter' || e.key === 'Tab') {
                const selectedItem = items[menuState.activeIndex];
                if (selectedItem) {
                    // FIX: Add type guard to ensure selectedItem is an object before using the 'in' operator.
                    if (menuState.mode === 'tools-search' && typeof selectedItem === 'object' && 'command' in selectedItem) {
                        applyMention(selectedItem.command!, /(?:\s|^)\/\w*$/);
                    } else if (menuState.mode === 'files-search') {
                        applyMention(`@${selectedItem}`, /(?:\s|^)@\S*$/);
                    }
                }
            }
            return;
        }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const canSendMessage = !isLoading && input.trim();
      if (canSendMessage) {
        e.currentTarget.closest('form')?.requestSubmit();
      }
    }
  };

  const renderMenuContent = () => {
    if (menuState.mode === 'main' || menuState.mode === 'tools-search') {
      const items = menuState.mode === 'main' ? tools : filteredTools;
      const filteredItems = items.filter(item => !item.hasSubMenu);
      
      return (
        <>
        {menuState.mode === 'main' && (
           <button
             type="button"
             onClick={() => setMenuState(p => ({ ...p, mode: 'context', activeIndex: 0 }))}
             className={`w-full flex items-center justify-between gap-3 p-3 text-left rounded-lg transition-colors hover:bg-zinc-700`}
           >
             <div className="flex items-center gap-3">
               <PaperclipIcon className="w-5 h-5 text-zinc-300" />
               <span className="text-zinc-200">Manage context</span>
             </div>
             <ChevronRightIcon className="w-5 h-5 text-zinc-500" />
           </button>
        )}
        {filteredItems.map((tool, index) => (
          <button
            key={tool.id}
            type="button"
            onClick={() => applyMention(tool.command!, /(?:\s|^)\/\w*$/)}
            className={`w-full flex items-center justify-between gap-3 p-3 text-left rounded-lg transition-colors ${menuState.activeIndex === index && menuState.isOpen ? 'bg-zinc-700' : 'hover:bg-zinc-700'}`}
          >
            <div className="flex items-center gap-3">
              <tool.icon className="w-5 h-5 text-zinc-300" />
              <span className="text-zinc-200">{tool.label}</span>
            </div>
          </button>
        ))}
        </>
      );
    }
    if (menuState.mode === 'context' || menuState.mode === 'files-search') {
      const items = menuState.mode === 'context' ? workspaceFilePaths : filteredFiles;
      return (
        <>
          {menuState.mode === 'context' && (
            <button type="button" onClick={() => fileInputRef.current?.click()} className={`w-full flex items-center gap-3 p-3 text-left rounded-lg transition-colors hover:bg-zinc-700`}>
              <PlusIcon className="w-5 h-5" /> Upload new file
            </button>
          )}
          {menuState.mode === 'context' && items.length > 0 && <div className="border-t border-zinc-700/50 my-1" />}
          
          <div className="max-h-60 overflow-y-auto pr-1">
             {items.length === 0 && menuState.mode === 'context' && (
                <p className="text-sm text-zinc-500 p-3 text-center">Your workspace is empty.</p>
             )}
            {items.map((path, index) => (
              <div 
                key={path} 
                onClick={() => {
                  if (menuState.mode === 'files-search') {
                     applyMention(`@${path}`, /(?:\s|^)@\S*$/);
                  }
                }}
                className={`w-full flex items-center justify-between gap-3 p-2 text-left rounded-lg transition-colors ${menuState.mode === 'files-search' ? (menuState.activeIndex === index ? 'bg-zinc-700' : 'hover:bg-zinc-700 cursor-pointer') : ''}`}
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <FileIcon className="w-5 h-5 text-zinc-400 flex-shrink-0" /> 
                  <span className="truncate text-zinc-300 text-sm">{path}</span>
                </div>
                 {menuState.mode === 'context' && (
                   <input
                     type="checkbox"
                     checked={contextFiles.has(path)}
                     onChange={(e) => onContextChange(path, e.target.checked)}
                     className="w-4 h-4 bg-zinc-700 border-zinc-600 rounded text-zinc-300 focus:ring-zinc-500"
                   />
                 )}
              </div>
            ))}
          </div>
        </>
      );
    }
    return null;
  };

  return (
    <div ref={ref} className="absolute bottom-0 w-full p-4 md:p-6 bg-gradient-to-t from-zinc-900 to-transparent">
      <div className="relative">
        <div
            ref={menuRef}
            className={`absolute bottom-[calc(100%_+_8px)] left-0 w-72 bg-zinc-800/90 backdrop-blur-xl border border-zinc-700 rounded-2xl p-2 shadow-lg origin-bottom-left transition-all duration-200 ease-out ${
              menuState.isOpen
                ? 'opacity-100 scale-100 translate-y-0'
                : 'opacity-0 scale-95 translate-y-2 pointer-events-none'
            }`}
        >
          {renderMenuContent()}
        </div>
        <form onSubmit={(e) => onSendMessage(e)} className="flex items-end gap-2 bg-zinc-800/60 backdrop-blur-md border border-zinc-700/50 rounded-3xl p-2">
          <button
            ref={plusButtonRef}
            type="button"
            onClick={() => setMenuState(p => ({ isOpen: !p.isOpen, mode: 'main', query: '', activeIndex: 0 }))}
            disabled={isLoading}
            className={`w-12 h-12 flex-shrink-0 flex items-center justify-center text-zinc-400 hover:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-400 rounded-full disabled:opacity-50 transition-transform duration-200 ${menuState.isOpen && menuState.mode !== 'files-search' && menuState.mode !== 'tools-search' ? 'rotate-45 bg-zinc-700 text-zinc-100' : ''}`}
            aria-label="More options"
            aria-expanded={menuState.isOpen}
          >
            <PlusIcon className="w-5 h-5" />
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            multiple
            hidden
            accept="image/*,application/pdf,.txt,.md,text/plain"
          />
          <div className="relative flex-1 flex items-end">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              placeholder={'Ask anything, or type / for tools, @ for files...'}
              disabled={isLoading}
              className={`w-full bg-transparent focus:outline-none text-lg placeholder:text-zinc-500 disabled:opacity-50 resize-none overflow-hidden max-h-48 py-2.5 px-2 transition-all`}
              rows={1}
            />
          </div>
          <button
            type={isLoading ? 'button' : 'submit'}
            onClick={isLoading ? onStopStreaming : undefined}
            disabled={!isLoading && !input.trim()}
            className="w-12 h-12 bg-zinc-100 text-zinc-900 rounded-full flex-shrink-0 flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-zinc-400 disabled:bg-zinc-700 disabled:text-zinc-500 transition-colors"
            aria-label={isLoading ? 'Stop generating' : 'Send message'}
          >
            {isLoading ? <StopIcon className="w-6 h-6" /> : <SendIcon className="w-6 h-6" />}
          </button>
        </form>
      </div>
    </div>
  );
});