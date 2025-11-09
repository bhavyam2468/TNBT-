# Project Changelog

This document tracks the development progress of the application, outlining implemented features and the roadmap for future development based on the project specifications.

## ✅ Implemented Features (v1.0)

The current version of the application includes the foundational features for an agentic chat experience.

### 1. Agentic Task Execution (TaskScript)

*   **Core Agentic Loop:** A recursive workflow is implemented, allowing the AI to handle complex, multi-step tasks autonomously. The system repeatedly calls the model until a `$$task_completed()` command is issued.
*   **TaskScript Parsing:** The frontend can parse a streaming response containing custom commands (`$$task`, `$$chat`, `$$reason`, `$$edit`, `$$task_completed`) in real-time.
*   **Dynamic UI Rendering:**
    *   Tasks are displayed in a dedicated, styled block with a title and status (In Progress/Completed).
    *   `$$reason()` outputs are rendered in a collapsible "Reasoning" section.
    *   `$$chat()` outputs are displayed as standard model messages.
    *   Background operations (like `$$edit`) show a dynamic status message (e.g., "Editing index.html...") to the user.
*   **Sandboxed Workspace:** A virtual workspace (`workspace.ts`) exists to handle file creation, editing (`$$edit`), and providing downloadable links (`[Title](0/filename)`) to the user.
*   **System Prompt:** A detailed system prompt is defined in `constants.ts` to instruct the AI on how to use TaskScript and the agentic workflow.

### 2. Project Mode UI

*   **Dual-Pane Layout:** A toggleable "Project Mode" provides a side-by-side view with the chat on one side and a "Project Area" on the other.
*   **Fluid Animations:** The transition between standard chat and Project Mode is smoothly animated.
*   **Consistent Aesthetics:** The entire UI maintains the minimalist, greyscale, and translucent design language.
*   **Responsive Design:** The layout adapts for mobile devices, ensuring a functional experience on smaller screens.

### 3. Core Chat Functionality

*   **Streaming Responses:** Model responses are streamed in real-time for a fluid user experience.
*   **File Uploads:** Users can attach files (images, text, etc.) to their messages.
*   **Message Editing & Regeneration:** Users can edit their prompts and regenerate model responses.
*   **Branching Conversations:** Editing a prompt creates a new branch in the conversation, which users can navigate.
*   **Image Generation:** The application integrates with an image generation model, and the generated image is displayed directly in the chat.

---

## 🚀 Roadmap (Next Steps)

The following is a step-by-step plan to implement the advanced features outlined in the project brief.

### Phase 1: Advanced Workspace & Context Management

This phase focuses on making the sandboxed workspace more robust, intelligent, and interactive.

1.  **Unify the Sandbox:**
    *   **Goal:** Create a single, persistent source of truth for all files.
    *   **Action:** Modify the system so that user-uploaded files and AI-generated images are automatically saved into the `workspace` with unique filenames. This will allow the AI to reference them later.
2.  **Implement `shared_context.json`:**
    *   **Goal:** Provide the AI with metadata about the workspace.
    *   **Action:** Create a mechanism to generate and update a `shared_context.json` file within the workspace. This file will contain a file tree and a log of recent events (e.g., `"user uploaded 'data.csv'"`). This file will be included in the context for every API call.
3.  **Introduce Folder Management:**
    *   **Goal:** Allow the AI to organize the workspace.
    *   **Action:**
        *   Upgrade `workspace.ts` from a simple `Map` to a structure that supports a file hierarchy (directories).
        *   Implement a new `$$mkdir("foldername")` command.
        *   Update the `$$edit()` command to accept file paths (e.g., `$$edit("src/components/Button.tsx")`).

### Phase 2: Standalone Functions & Granular Editing

This phase focuses on making the AI's tools more flexible and powerful.

1.  **Decouple Functions from Tasks:**
    *   **Goal:** Allow the AI to use functions like `$$reason()` and `$$edit()` in any response, not just within a `$$task()` block.
    *   **Action:** Refactor the frontend parsing logic to identify and render function blocks (e.g., a collapsible reasoning section) anywhere in the chat flow, independent of the "Task Mode".
2.  **Implement `$$deepedit()`:**
    *   **Goal:** Provide the AI with powerful file manipulation capabilities beyond simple overwriting.
    *   **Action:**
        *   Create the parsing logic for the new `$$deepedit("filename", "string_to_find"?, line_number?)` command.
        *   Implement the backend logic in `workspace.ts` to handle the three primary modes: append, find-and-replace, and delete.
        *   Update the system prompt in `constants.ts` with a detailed explanation of `$$deepedit()`, including strategies to handle potential pitfalls (e.g., editing from bottom-to-top, providing more context in the find string).
3.  **Refine `$$edit()` Behavior:**
    *   **Goal:** Ensure `$$edit()` is purely for overwriting files.
    *   **Action:** Confirm that the current implementation of `$$edit()` consistently overwrites files from the beginning, as per the new specification.

### Phase 3: Enhanced User Interaction & Context Control

This phase focuses on improving the user's ability to interact with the workspace and giving the AI tools to manage its own context.

1.  **Build Keyboard-First Controls:**
    *   **Goal:** Empower users with efficient, keyboard-driven commands.
    *   **Action:**
        *   Implement a slash command (`/`) popup menu, merge it and the + menu thats already present and create a sub menu for adding fies with upload file burtton in that which is acccessible through @mention  in the chat input for selecting tools (e.g., `/imagegen`).
        *   Implement an at-mention (`@`) popup for searching and selecting files from the workspace to reference them in the prompt.
        *   Add tab-completion for both menus.
2.  **Implement AI-Managed Context:**
    *   **Goal:** Optimize token usage by allowing the AI to control which files are in its context.
    *   **Action:**
        *   Introduce new commands: `$$add_context("file1", ...)` and `$$remove_context("file1", ...)`.
        *   Implement logic that intercepts these commands, updates the list of files to be sent in the next API call's history, and then immediately re-triggers the agentic loop.
3.  **Summarize Chat History for API:**
    *   **Goal:** Further reduce token usage by sending summarized history instead of raw TaskScript.
    *   **Action:** Develop a function that can parse a completed model turn containing TaskScript and convert it into a concise JSON summary (e.g., `{ "tool": "edit", "file": "app.js", "summary": "Added a new function." }`) before it's added to the history for subsequent calls.


phase 4
    Okay for the context approach, hear me out, replace the name "add files" with "manage context >"
    now opening that box will show the same files but rather a checkbox view of which fies are in context and which are not so the user and the ai can both manage the context, the ai by passing the context commands, add/remove context and the user by selecting the checkbox, the backend automatically just puts every file initially into the context and there is no "auto remove" implementartion like the backend will remove the files from context when its n number of prompts old, no, so the users and ai can remove them, also make functions more versatile by prompting ai and robusting the backend to write and parse functions anywhere in the response respectively.

    also the tab button should select the tool, right now its directly sending the prompt 
    and replace the whole fileuploading scene, like wheever you upload a file it shows file uploaded as a toast and it appears in the workspace (manage workspace buttons) and like the only popup on the chatinput is a like mentioned file

    okay let me make it a bit clear
    adding context and refering context are 2 different things, when the user first uploads a file, its add to workspace, added to context and it name is added as a reference filename with the prompt 
    
    the chatbot also manages context not reference
    

    but the checkboxes
    see
    this is a bit complicated
    
    say a user uploads three files 1 2 and 3
    all three are uploaded in context and reffered and shown in chatinput that they are reffered 

    now when the user sends a second prompt, they are still in context but not referred

    now if the user or the ai removes them from context and adds them back before a conversation (one exchange of prompt and output) takes place, its still not reffered

    but if a conversation has taken place and the users after a short or a long while reselects a file in the checkbox, its reffered 

    you feel me?
    like you get why it makes sense?


    this is context hygiene, not file management.
You’re basically distinguishing workspace, context, and reference, and the UX you’re describing makes absolute sense for an AI-driven environment. Let me translate your brainwave into clean architecture terms so you can wire it without it collapsing into chaos.
🧩 Mental Model
Workspace = the sandbox itself. All files that exist, regardless of whether they’re relevant right now.
Context = the AI’s current awareness. Which files it sees in system prompt payloads.
Reference = the conversation-local usage — which files are explicitly tied to this message.
So:
workspace ⊇ context ⊇ reference
