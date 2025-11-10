
interface FileNode {
  type: 'file';
  content: string; // base64 for images/binary, text for text
  mimeType: string;
}

interface DirectoryNode {
  type: 'directory';
  children: { [name: string]: FileNode | DirectoryNode };
}

export type FsNode = FileNode | DirectoryNode;

class WorkspaceManager {
  private root: DirectoryNode = { type: 'directory', children: {} };
  private eventLog: string[] = [];
  private readonly MAX_LOG_ENTRIES = 20;

  private _resolvePath(path: string, createMissingDirs = false): { parent: DirectoryNode; name: string } | null {
    const parts = path.split('/').filter(p => p);
    if (parts.length === 0) return null;

    let current: DirectoryNode = this.root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      let next = current.children[part];

      if (!next) {
        if (createMissingDirs) {
          next = { type: 'directory', children: {} };
          current.children[part] = next;
        } else {
          return null; // Path does not exist
        }
      }

      if (next.type !== 'directory') {
        console.error(`Path conflict: ${part} is a file, not a directory.`);
        return null; // Path is blocked by a file
      }
      current = next;
    }

    return { parent: current, name: parts[parts.length - 1] };
  }

  setFile(path: string, content: string, mimeType: string) {
    const resolved = this._resolvePath(path, true);
    if (!resolved) {
      console.error(`Invalid path for setFile: ${path}`);
      return;
    }
    const { parent, name } = resolved;
    parent.children[name] = { type: 'file', content, mimeType };
  }

  getFile(path: string): { content: string; mimeType: string } | undefined {
    const resolved = this._resolvePath(path, false);
    if (!resolved) return undefined;

    const { parent, name } = resolved;
    const node = parent.children[name];
    if (node && node.type === 'file') {
      return { content: node.content, mimeType: node.mimeType };
    }
    return undefined;
  }
  
  deepEditFile(path: string, contentToInsert: string, stringToFind?: string, lineNumberHint?: number) {
    const file = this.getFile(path);

    // If file doesn't exist, it's a simple creation.
    if (!file) {
      this.setFile(path, contentToInsert, 'text/plain'); // Assume text/plain for new files via edit
      return;
    }
    
    // Do not attempt to edit non-text files
    if (!file.mimeType.startsWith('text/')) {
       console.error(`Cannot deep edit a non-text file: ${path} of type ${file.mimeType}`);
       this.addEvent(`Error: Cannot deep edit non-text file ${path}`);
       return;
    }

    let currentContent = file.content;
    
    // Append mode
    if (!stringToFind) {
      const newContent = currentContent + contentToInsert;
      this.setFile(path, newContent, file.mimeType);
      return;
    }

    // Find and replace mode
    if (lineNumberHint !== undefined && lineNumberHint > 0) {
      const lines = currentContent.split('\n');
      let bestMatch = { index: -1, distance: Infinity };
      
      let runningIndex = 0;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        let searchIndex = -1;
        while ((searchIndex = line.indexOf(stringToFind, searchIndex + 1)) !== -1) {
          const charIndex = runningIndex + searchIndex;
          const distance = Math.abs((i + 1) - lineNumberHint);
          if (distance < bestMatch.distance) {
            bestMatch = { index: charIndex, distance };
          }
        }
        runningIndex += line.length + 1; // +1 for newline character
      }
      
      if (bestMatch.index !== -1) {
        const prefix = currentContent.substring(0, bestMatch.index);
        const suffix = currentContent.substring(bestMatch.index + stringToFind.length);
        const newContent = prefix + contentToInsert + suffix;
        this.setFile(path, newContent, file.mimeType);
      } else {
        console.warn(`Line hint for deepEdit on ${path} didn't find a match. Falling back to first occurrence replacement.`);
        const newContent = currentContent.replace(stringToFind, contentToInsert);
        this.setFile(path, newContent, file.mimeType);
      }

    } else {
      // No line hint, just replace the first occurrence.
      const newContent = currentContent.replace(stringToFind, contentToInsert);
      this.setFile(path, newContent, file.mimeType);
    }
  }

  mkdir(path: string) {
    const resolved = this._resolvePath(path, true);
     if (!resolved) {
      console.error(`Invalid path for mkdir: ${path}`);
      return;
    }
    const { parent, name } = resolved;
    if (!parent.children[name]) {
       parent.children[name] = { type: 'directory', children: {} };
    }
  }

  addEvent(event: string) {
    this.eventLog.unshift(`${new Date().toISOString()}: ${event}`);
    if (this.eventLog.length > this.MAX_LOG_ENTRIES) {
      this.eventLog.pop();
    }
  }

  private _getTree(node: DirectoryNode, prefix: string): string[] {
    let tree: string[] = [];
    const sortedKeys = Object.keys(node.children).sort();

    for (const name of sortedKeys) {
      const child = node.children[name];
      const currentPath = `${prefix}${name}`;
      if (child.type === 'directory') {
        tree.push(`${currentPath}/`);
        tree = tree.concat(this._getTree(child, `${currentPath}/`));
      } else {
        tree.push(currentPath);
      }
    }
    return tree;
  }
  
  getFileSystemTree(): DirectoryNode {
    return JSON.parse(JSON.stringify(this.root)); // Return a deep copy
  }
  
  listAllFiles(): { path: string, node: FileNode }[] {
    const files: { path: string, node: FileNode }[] = [];
    const traverse = (dir: DirectoryNode, prefix: string) => {
      const sortedKeys = Object.keys(dir.children).sort();
      for (const name of sortedKeys) {
        const node = dir.children[name];
        const currentPath = prefix ? `${prefix}/${name}` : name;
        if (node.type === 'file') {
          files.push({ path: currentPath, node });
        } else if (node.type === 'directory') {
          traverse(node, currentPath);
        }
      }
    };
    traverse(this.root, '');
    return files;
  }

  generateSharedContext(): string {
    const context = {
      fileTree: this._getTree(this.root, ''),
      eventLog: this.eventLog,
    };
    return JSON.stringify(context, null, 2);
  }

  downloadFile = (path: string) => {
    const file = this.getFile(path);
    if (!file) {
      console.error(`File not found in workspace: ${path}`);
      alert(`Error: File "${path}" not found in the workspace.`);
      return;
    }

    const isBase64 = /^[a-zA-Z0-9+/=]+$/.test(file.content) && file.content.length % 4 === 0;
    
    let blob;
    if (isBase64 && !file.mimeType.startsWith('text/')) {
       const byteCharacters = atob(file.content);
       const byteNumbers = new Array(byteCharacters.length);
       for (let i = 0; i < byteCharacters.length; i++) {
           byteNumbers[i] = byteCharacters.charCodeAt(i);
       }
       const byteArray = new Uint8Array(byteNumbers);
       blob = new Blob([byteArray], { type: file.mimeType });
    } else {
       const decodedContent = isBase64 ? atob(file.content) : file.content;
       blob = new Blob([decodedContent], { type: `${file.mimeType};charset=utf-8` });
    }
    
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = path.split('/').pop() || 'download';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}

export const workspace = new WorkspaceManager();
