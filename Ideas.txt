Add a floating project mode button in the upper right corner that makes the chat a sidebar and lets the main area be the project area, to be noted
1. We have to keep same translucency, greyscale and minimalism that we have
2. Transitioning to project mode should have a nice ease-in-out animation when the ui shifts
3. Make the sidebar look same as the main chatarea because any components you build from here, they would be for both sidechat and mainchat modes
Like just let it look like the chatinput and chats shift to the side and a main area appears, it would just look like mainchat but in mobile sizes and we have already built mainchat for mobile sizes devices, like literally, the project mode changes nothing on mobile, its not even a mode, its a seperate space that takes over the mainchat. Since we have less horizontal spacecin phone, we will keep the canvas (yes, that's what I'm calling the main area in project mode in landscape) as an overlay and the sidechat would be just the mainchat in mobile, tell me, do you understand what I'm exactly saying

Okay, now we are going for a MASSIVE step
See the project area is for the ai to build.. well... Projects
And the first thing i wanna do i let the ai build ui in project area

So the first thing we do is we define a design language, like apple has made swift ui, we can let our ai make custom components like progressbars, cards, stuff like that and hook in python to build functioning apps, but we need to make 
1. some sdks so the ai just has to write the logic and can plug it into already available components
2. A minimal, suitable design language that fits our project, including animations and everything so any component ai creates is not off
3. Functions and enviornment

Lets forget everything and work on the third thing first 


Okay we are going to build functions, example workflow would be like this 
Imagine a prompt "write an essay and send it to me as a text file"

Ai's output will go like:

$$task("Write an essay about climate change")  

$$reason("Step 1: I’ll outline the essay structure.") $$$  

$$chat("Starting the essay draft...") $$$  

$$reason("Step 2: Generating content for each section — introduction, body, conclusion.") $$$  

$$edit("essay.txt")
"Climate Change: The Defining Challenge of Our Time  

Human civilization has always evolved within a narrow climatic comfort zone.  
In the past century, our industrial expansion has begun to alter that balance,  
raising average global temperatures, melting ice caps, and unsettling ecosystems.  

**The Causes**  
The primary driver is greenhouse gas emissions from fossil fuels and deforestation.  
These gases trap heat, distorting weather patterns and amplifying extreme events.  

**The Consequences**  
Rising seas threaten coastal cities; droughts strain agriculture; wildfires devastate ecosystems.  
Climate refugees are no longer a theoretical concept—they are already among us.  

**The Path Forward**  
Mitigation demands rapid decarbonization, renewable energy adoption, and reforestation.  
Adaptation requires resilient infrastructure and equitable resource allocation.  
The solution is not purely technological but moral: a collective decision to preserve our shared home.  

In the end, the battle against climate change is not fought in laboratories or conferences,  
but in everyday choices—how we live, move, and consume."
$$chat("Draft completed. Saving file to workspace...") $$$
$$reason("Step 3: Review and finalize the essay.") $$$
"Essay finalized and stored." $$$  

$$chat("Done! Here’s your essay file: [Climate Essay](0/essay.txt)") $$$  

$$task_completed("Essay successfully written and exported as 'essay.txt'.")




Okay now I'm giving you a big thing to work on okay? You have to think this thoroughly, consider falisafes and stuff, add your creativity and manage for pitfalls my idea has because I'm not a software engineer, so take a break, freshen up your mind, and do this


And the third part is the first thing we have to do
Lets build functions and enviornment
So by enviornment i mean this

We give the ai a sandboxed folder, it has the ability to create multiple kinds of files and he could let the user access them by attaching a link which lets the user download it by functions

Now how would functions work, so the ai has now access to some functions
You have to system instruct the ai like this: it can respond normally to a prompt, or it can write $$task("title"), which shows the title in the chat and now anytime the model has to write anything, it would use functions, like $$chat() "strings of text to send to user" $$$, if it wants to create or edit a file in the sandboxed workspace it has it can pass $$edit("filename"[creates the file if not present, if present, rewrites it]) "content" $$$ and like  also it can pass [Title](0/filename) to send user the file as a downloadable link and all the files in the workspace should be cached to the context
So like most functions require a $$$ to represent the end of the function so if it actually wants to send a dollar, it should use escape sequence like \$\$ for showing $$ in chat and once the task is completed the llm writes $$task_completed("optional summary/execution notes/logs")
Also know that the backend once it knows its a task like once the ai writes somewhere $$task(), it calls the ai api recursively to work on it until the ai passes $$task_completed() so explicitly mention that or api calls will be flooded, this multi call is an agentic workflow so the llm can handle big tasks without any human intervention
Also there's another function $$reason()"string of reason" $$$ which is also like shown in ui but in a collapsible bar, the ai can call it and write its thoughts, so a workflow can be like 


Okay now hear me out
DO NOT use the project area, because 
1. Ive planned what its meant for, this is not it
2. We do not have to show user the sandboxed environment

Secondly, create 2 files
1. Constants.ts where you write the system prompt
2. Tools.ts or functions.ts or preferably both where you define the functions and parameters, and write the code for tools

Thirdly and most importantly, when the ai is editing a file or interacting with the workspace, the user should see a dynamically formatted text like "Editing the file x" or something, like during any kind of task or function that ai calls that works in the background where the user can't see, the user should see something. Also the task should also be dynamic and like while streaming only, like its streaming and pases and edit function, the writing text with shimmer is seen and stuff like that

Anyways write a long system instruction prompt and like explain him that if it doesn't pass the task completed it can go in a loop, also explain it that  if his token limit is reaching for output, he can quit response mid sentence in task mode without task completed and another api call will be autmoatically made and he can continue from there and then so like, its fine and stuff




Okay now I'm giving you a big thing to work on okay? You have to think this thoroughly, consider falisafes and stuff, add your creativity and manage for pitfalls my idea has because I'm not a software engineer, so take a break, freshen up your mind, and do this

You know the sandboxed enviornment and tools we have, lets make it a bit better 

Firstly the sandbox, let's make that universal
From now, if it's not already this, make it so that when a user uploads a document or like an image, its saved in the sandboxed enviornment only, and since every file is fed to the ai from the sandbox, the ai just gets a notification with users prompt that user referred to this file... Like if i attach a document, its uploaded to sandboxed and is now sent to the ai everytime but this specific time, the ai gets a text with the user's prompt that user referred this file 
Also whenever an ai generates an image using image generation, its saved to the sandboxed enviornment only
And the ai can refer it in chat at anytime too
Like if there's an image and the ai sends [placeholder text in case image doesn't load](0/filename.jpg or png or svg whatever) it automatically renders into the chat
Like just make the sandboxed enviornment intivitive and senseful,

Okay also, we need a shared_context.json file to be in the sandbox that dynamically updates "user uploaded a file named """ or "ai generated an image named """ stuff like that, it also contains the file tree in an array so that the ai can see what files are present, also let it create folders if it wants to tidy up multiple tasks, literally give it an $$mkdir("foldername") command and if it wants to create files in there it can just $$edit(0/foldername/filename.ext) undefined $$$

Also, for this whole, we will have to create some new set of tools, functions and ui for context management
Lets make this a bit cooler, from now, make the ui so that when the + button is clicked, it doesn't directly show "upload files", it shows "add files   >" and clicking it shows a new menu of the upload button at the top and all the files available in the sandbox except metadata or shared context or system level files under it... Clicking any of them pastes them in the document upload component we have already built, but along with that it also adds them in the chat mentioned as @0/filename.ext and that's the cool thing, we are adding it so that the users can control the whole chat app from keyboard
Writing @ will popup the filestorage or the sandbox, and writing any filename will like search that file, and writing like "filena" and pressing tab will automatically select 0/filename.ext if it's the closest match
And writing / will popup the menu and you can write "ima" and press tab to select image gen, or click on it, its like a search function if you're getting me

For context management though, lets add some features the ai can use, these are new functions
1. addcontext(fileadress_1, fileadress_2) this is a key command, like since we can't dynamically update the ai's context, we ask ai to pass these commands which doesn't just add context but automatically reruns an api call so it seems to the user like we dynamically updated its context
Say the ai did a task of creating 3 files, index.html, styles.css, and script.js and they all are stored in sandbox
But they are always going to the ai so its wasting tokens, now the ai can pass "context_remove("fileadress_1", "fileadress_2") to remove a specific file from its context.... Make sure it does that only when it feels these files are unimportant because re-adding those files takes up an extra request and each api request also has a cost, not just tokens




Also, when it uses the commands, in chathistory where using context caching, make sure you aren't feeding it raw context with tooluse, and rather a json
Like if it used some particular tool, like started a task of writing a website, you don't feed it that whole thing
You just feed it 
{task
Reasoning: ""
Chat_output: ""
} Stuff like that, because you are already feeding it index.html etc from sandbox, adding them in chat context too just wastes tokens, also this json would be useful because we would let users export the chat in the future.



Also, tools, okay the functions we have implemented and the tools we have built around it, its fine, but its centred, like it feels like they all just work together and are designed for a specific task, make it so that the ai can use any tool standalone
Like it makes sense, if the ai replies by default, it renders into chat, if the ai sends $$chat() in between chat, its still chat, if it sends $$reason(), its response is sent inside a collapsible reasoning bar in normal chat, and continues to stream in there until it passes $$$ if it sends edit() command, it can edit a file normally, ask it to use a task only when it feels like it could need recursions, unless no, if it passes the task, then everything like reasoning and stuff are rendered in the bubble, the reasoning dialogue, it can be used in normal chat too right? Just copy paste it so it can also work standalone and let the ai use standalone functions from now and make the backend so robust that it can pass any function anywhere anytime and the backend will still understand and do it automatically 

And let's create a new function, okay see, we aren't creating a necessarily new function, but like we have to create a better edit function, so from now, there would be two kinds of edits
1.
$$edit("name of the file") 
If the filename isn't present in the sandbox, its automatically created, if it's present, its REWRITTEN FROM START, this is a massive change, okay, previously it added stuff, now it just rewrites$$$
$$deepedit("name of the file", "string parameter(optional)", integer parameter(optional))
If the ai doesn't mention any string name, it continues writing a file, like appeds to the end of the file, yes it does the function of what the edit command did initially, but there are editions, which are if it writes something in the string parameter, that thing is replaced with what it writes inside the deepedit command, yes, its find and replace. It ends the need to have a delete command, it can just add the string parameter and keep the deepedit command empty, line deleted, an add, it can write one line in the string parameter and rewrite it along with more lines to add at a specific point, or command like that to perform file operations. Now, the integer, its mainly useful for codefiles like python file that mentions some lines twice, so like what if two blocks of code match the string in find, okay firstly solve it by telling in the system prompt that if it gets a file that contains same lines, then too add more lines in the string parameter from above and below to navigate what exactly do you wanna replace, and just rewrite them... But still, the integer parameter helps the ai to refer what line its talking, so if it sends 120 in integer, the backend finds the closest string match to the string parameter nearest the line 120, not exactly on that line since the ai can hallucinate the line number, but closest to that line.$$$

Okay now some things to consider: my approach is an idea, you are an engineer, i can think of problem, you have to find solutions, but the thing is, i cant tell you the problems in the solution, like literally, i cant notice the caveats or problems that can happen in my approaches, none of them is foolproof, so you have to also think for bugs and vulnerabilities in my approach and fix them, like i thought of one, but i might be missing a hundred more, like handling whitespace and stuff... So just like help me, think this

See, whenever recursion happens and say ai has edited and deepedited some files, the new set of files appear in the context, but the ai can't dynamically update its context while streaming, so if it's deepediting, and it has two perfome multiple deepedits to a file, say it performs the first deepedit in the code on line 30, and adds like 50 lines, then it refers line 120 to perform the next deepedit because the code it has referred is around that line... But since it performed a deepedit and added 50 lines, line 120 is actually line 170 now, and the actual line 120 might have some other matching find block nearby, it has two fixes, 1. We don't rely much on the integer, its just a reference, to be precise, just add more code in the string parameter and rewrite it with changes. 2. Bottom to top editing, tell it if it wants to make more than one edits, it starts from an edit from the last line and then goes to the top

Example 

See, if the ai passes something like it like wants to write something around line 170

Like $$deepedit[["app.tsx", "function applySettings() {", 170]]
function applySettings() {
  settings.pomodoroTime = pomodoroTimeInput.value * 60;
      settings.shortBreakTime = shortBreakTimeInput.value * 60;
          settings.longBreakTime = longBreakTimeInput.value * 60;
              settings.autoStart = autoStartInput.checked;"$$$

              So its like nice
}}]]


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
