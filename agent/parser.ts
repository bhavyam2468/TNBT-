import { TaskStep, ParserResult } from '../types.ts';
import { workspace, DeepEdit } from '../workspace.ts';
import { logger } from '../logger.ts';

// Helper to unescape string content from the model, handling \n, \", etc.
export const unescapeContent = (content: string | undefined): string => {
    if (!content) return '';
    try {
        // Use JSON.parse on a quoted string to robustly handle all valid JSON escape sequences.
        return JSON.parse(`"${content}"`);
    } catch (e) {
        // Fallback for malformed strings that might come from the model stream mid-flight.
        return content
            .replace(/\\"/g, '"')
            .replace(/\\t/g, '\t')
            .replace(/\\n/g, '\n')
            .replace(/\\\\/g, '\\');
    }
};

type ToolCall =
    | { type: 'chat'; content: string }
    | { type: 'reason'; content: string }
    | { type: 'edit'; filename: string; content: string }
    | { type: 'deepedit'; filename: string; edit: DeepEdit }
    | { type: 'mkdir'; path: string }
    | { type: 'task_completed'; summary: string }
    | { type: 'add_context'; files: string[] }
    | { type: 'remove_context'; files: string[] };

export const parseAndProcessModelResponse = (text: string): ParserResult => {
    const toolCalls: ToolCall[] = [];
    
    // This regex now supports both quoted content and markdown code blocks for edit.
    // \x60 is the hex code for ` to avoid issues with template literal syntax.
    const commandRegex = /(\$\$task\("([^"]*)"\)|(\$\$chat\("((?:[^"\\]|\\.)*)"\)\s*\$\$\$)|(\$\$reason\("((?:[^"\\]|\\.)*)"\)\s*\$\$\$)|(\$\$edit\("([^"]*)"\)\s*(?:"((?:[^"\\]|\\.)*)"|\x60\x60\x60(?:[a-zA-Z]*)?\s*\n([\s\S]*?)\n\x60\x60\x60)\s*\$\$\$)|(\$\$deepedit\((.*?)\)(?:\s*(?:"((?:[^"\\]|\\.)*)"|\x60\x60\x60(?:[a-zA-Z]*)?\s*\n([\s\S]*?)\n\x60\x60\x60))?\s*\$\$\$)|(\$\$mkdir\("([^"]*)"\))|(\$\$task_completed\("([^"]*)"\))|(\$\$add_context\(([^)]*)\))|(\$\$remove_context\(([^)]*)\)))/gs;

    let lastIndex = 0;
    let match;

    const parseContextArgs = (args: string) => args.split(',').map(s => s.trim().replace(/"/g, ''));

    // --- PASS 1: Collect all tool call intentions ---
    while ((match = commandRegex.exec(text)) !== null) {
        const precedingText = text.substring(lastIndex, match.index).trim();
        if (precedingText) {
             precedingText.split('\n\n').filter(p => p.trim()).forEach(p => {
                toolCalls.push({ type: 'chat', content: p.replace(/\\\$/g, '$') });
            });
        }

        const [
            , , , , chatContent, , reasonContent,
            , editFilename, quotedEditContent, codeBlockEditContent,
            , deepeditArgsString, quotedDeepeditContent, codeBlockDeepeditContent,
            , mkdirPath, , taskSummary, , addContextArgs, , removeContextArgs
        ] = match;

        if (chatContent !== undefined) {
            toolCalls.push({ type: 'chat', content: unescapeContent(chatContent).replace(/\\\$/g, '$') });
        } else if (reasonContent !== undefined) {
            toolCalls.push({ type: 'reason', content: unescapeContent(reasonContent) });
        } else if (editFilename !== undefined) {
            const finalContent = quotedEditContent !== undefined ? unescapeContent(quotedEditContent) : (codeBlockEditContent || '');
            toolCalls.push({ type: 'edit', filename: editFilename, content: finalContent });
        } else if (deepeditArgsString !== undefined) {
            let finalContent = quotedDeepeditContent !== undefined ? unescapeContent(quotedDeepeditContent) : (codeBlockDeepeditContent || '');
            const args: (string | number)[] = [];
            const argsRegex = /"((?:[^"\\]|\\.)*)"|(\d+)/g;
            let argMatch;
            while ((argMatch = argsRegex.exec(deepeditArgsString)) !== null) {
                if (argMatch[1] !== undefined) { args.push(unescapeContent(argMatch[1])); } 
                else if (argMatch[2] !== undefined) { args.push(parseInt(argMatch[2], 10)); }
            }
            if (args.length === 0) continue;
            const deepeditFilename = args[0] as string;
            let findString: string | undefined = undefined;
            let lineHint: number | undefined = undefined;
            
            if (args.length === 2) {
                if (typeof args[1] === 'string' && finalContent === '') { finalContent = args[1]; }
                else if (typeof args[1] === 'string') { findString = args[1]; } 
                else if (typeof args[1] === 'number') { lineHint = args[1]; }
            } else if (args.length === 3) {
                if (typeof args[1] === 'string' && typeof args[2] === 'string' && finalContent === '') {
                    findString = args[1]; finalContent = args[2];
                } else if (typeof args[1] === 'string' && typeof args[2] === 'number') {
                    findString = args[1]; lineHint = args[2];
                }
            }
            toolCalls.push({ type: 'deepedit', filename: deepeditFilename, edit: { contentToInsert: finalContent, stringToFind: findString, lineNumberHint: lineHint } });
        } else if (mkdirPath !== undefined) {
            toolCalls.push({ type: 'mkdir', path: mkdirPath });
        } else if (taskSummary !== undefined) {
            toolCalls.push({ type: 'task_completed', summary: unescapeContent(taskSummary) });
        } else if (addContextArgs !== undefined) {
            toolCalls.push({ type: 'add_context', files: parseContextArgs(addContextArgs) });
        } else if (removeContextArgs !== undefined) {
            toolCalls.push({ type: 'remove_context', files: parseContextArgs(removeContextArgs) });
        }
        
        lastIndex = commandRegex.lastIndex;
    }

    // --- PASS 2: Process tool calls with intelligent batching ---
    const steps: TaskStep[] = [];
    let summary: string | undefined;
    let isComplete = false;
    const contextAdd: string[] = [];
    const contextRemove: string[] = [];
    const editedFiles = new Set<string>();

    const deepEditsByFile = new Map<string, DeepEdit[]>();
    toolCalls.filter((tc): tc is Extract<ToolCall, {type: 'deepedit'}> => tc.type === 'deepedit').forEach(call => {
        if (!deepEditsByFile.has(call.filename)) {
            deepEditsByFile.set(call.filename, []);
        }
        deepEditsByFile.get(call.filename)!.push(call.edit);
    });

    for (const [filename, edits] of deepEditsByFile.entries()) {
        logger.log(`[Parser] Applying ${edits.length} batched deep edits to "${filename}"`);
        if (!workspace.getFile(filename)) {
            const firstEdit = edits[0];
            const content = firstEdit.stringToFind ? `Warning: Attempted to replace "${firstEdit.stringToFind}" in a non-existent file. Created file with new content instead.\n\n${firstEdit.contentToInsert}` : firstEdit.contentToInsert;
            workspace.setFile(filename, content, 'text/plain');
            // FIX: The 'warn' method does not exist on the logger. Using 'log' instead.
            logger.log(`[Parser] Attempted deepedit on non-existent file "${filename}". Creating it instead.`);
        } else {
             workspace.applyBatchedDeepEdits(filename, edits);
        }
        editedFiles.add(filename);
        workspace.addEvent(`AI deep edited file: ${filename}`);
        steps.push({ type: 'status', content: `Updated file ${filename}` });
    }
    
    for (const call of toolCalls) {
        switch (call.type) {
            case 'chat': steps.push({ type: 'chat', content: call.content }); break;
            case 'reason': steps.push({ type: 'reason', content: call.content }); break;
            case 'edit':
                if (deepEditsByFile.has(call.filename)) continue;
                logger.log(`[Parser] Executing $$edit on "${call.filename}"`);
                workspace.setFile(call.filename, call.content, 'text/plain');
                editedFiles.add(call.filename);
                workspace.addEvent(`AI edited file: ${call.filename}`);
                steps.push({ type: 'status', content: `Updated file ${call.filename}` });
                break;
            case 'deepedit': break; // Handled in batch
            case 'mkdir':
                logger.log(`[Parser] Executing $$mkdir: "${call.path}"`);
                workspace.mkdir(call.path);
                workspace.addEvent(`AI created directory: ${call.path}`);
                break;
            case 'task_completed':
                summary = call.summary;
                isComplete = true;
                break;
            case 'add_context':
                contextAdd.push(...call.files);
                steps.push({ type: 'status', content: `Adding ${call.files.join(', ')} to context.` });
                break;
            case 'remove_context':
                contextRemove.push(...call.files);
                steps.push({ type: 'status', content: `Removing ${call.files.join(', ')} from context.` });
                break;
        }
    }
    
    const remainingText = text.substring(lastIndex);
    if (remainingText.trim()) {
      const incompleteEditMatch = remainingText.match(/^\s*\$\$edit\("([^"]*)"/);
      const incompleteDeepEditMatch = remainingText.match(/^\s*\$\$deepedit\("([^"]*)"/);
      const incompleteMkdirMatch = remainingText.match(/^\s*\$\$mkdir\("([^"]*)"/);
      const incompleteChatMatch = remainingText.match(/^\s*\$\$chat\("((?:[^"\\]|\\.)*)/);
      const isPotentiallyIncompleteCommand = /^\s*\$\$/.test(remainingText);

      if (incompleteEditMatch) {
          steps.push({ type: 'status', content: `Editing ${incompleteEditMatch[1]}...` });
      } else if (incompleteDeepEditMatch) {
          steps.push({ type: 'status', content: `Editing ${incompleteDeepEditMatch[1]}...` });
      } else if (incompleteMkdirMatch) {
          steps.push({ type: 'status', content: `Creating directory ${incompleteMkdirMatch[1]}...` });
      } else if (incompleteChatMatch) {
          steps.push({ type: 'chat', content: unescapeContent(incompleteChatMatch[1]).replace(/\\\$/g, '$') });
      } else if (isPotentiallyIncompleteCommand) {
          logger.log(`[Parser] Detected potential incomplete command, waiting: "${remainingText}"`);
      } else {
          remainingText.trim().split('\n\n').filter(p => p.trim()).forEach(p => {
              steps.push({ type: 'chat', content: p.replace(/\\\$/g, '$') });
          });
      }
    }
    
    return { steps, summary, isComplete, contextAdd, contextRemove, editedFiles: Array.from(editedFiles) };
};