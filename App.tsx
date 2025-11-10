import React from 'react';
import { useChatAgent } from './hooks/useChatAgent.ts';
import { ChatMessage } from './components/ChatMessage.tsx';
import { Footer } from './components/Footer.tsx';
import { ProjectArea } from './components/ProjectArea.tsx';
import { DeveloperConsole } from './components/DeveloperConsole.tsx';
import { LayoutIcon, TerminalIcon } from './components/icons.tsx';
import { workspace } from './workspace.ts';

// --- DEVELOPMENT ---
// Set to true to enable the developer console for debugging.
// This will be completely removed from the build when set to false.
const DEV_MODE = true;
// -----------------

export default function App() {
  const {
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
    isApiKeyMissing
  } = useChatAgent();
  
  if (isApiKeyMissing) {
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
