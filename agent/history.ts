import { Message, ModelMessage } from '../types.ts';
import { workspace } from '../workspace.ts';

// Helper to convert our message format to the API's format
export const toApiHistory = (messages: Message[], contextFiles: Set<string>) => {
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
