
import React from 'react';
import { TextShimmer } from './TextShimmer';
import { 
    CheckCircleIcon, 
    EditIcon, 
    FolderPlusIcon, 
    FilePlusIcon, 
    FileMinusIcon, 
    InfoIcon 
} from './icons';

interface StatusUpdateProps {
  content: string;
}

const getStatusDetails = (content: string) => {
  // In-progress actions
  if (/^(Editing|Deep editing)/i.test(content)) {
    return { Icon: EditIcon, className: 'text-zinc-400', isShimmer: true, pulseIcon: true };
  }
  if (/^Creating directory/i.test(content)) {
    return { Icon: FolderPlusIcon, className: 'text-zinc-400', isShimmer: true, pulseIcon: true };
  }
  if (/^Adding.*to context/i.test(content)) {
    return { Icon: FilePlusIcon, className: 'text-zinc-400', isShimmer: true, pulseIcon: true };
  }

  // Success/completion actions
  if (/^Updated file|^AI edited file|^AI deep edited file|^AI created directory/i.test(content)) {
    return { Icon: CheckCircleIcon, className: 'text-green-400', isShimmer: false, pulseIcon: false };
  }

  // Neutral/informational actions
  if (/^Removing.*from context/i.test(content)) {
    return { Icon: FileMinusIcon, className: 'text-zinc-500', isShimmer: false, pulseIcon: false };
  }

  // Fallback for any other status (e.g., incomplete stream)
  return { Icon: InfoIcon, className: 'text-zinc-400', isShimmer: /^\.\.\.$/.test(content.trim()), pulseIcon: false };
};


export const StatusUpdate: React.FC<StatusUpdateProps> = ({ content }) => {
  const { Icon, className, isShimmer, pulseIcon } = getStatusDetails(content);
  
  return (
    <div className={`flex items-center gap-2.5 text-sm not-prose ${className}`}>
      <Icon className={`w-4 h-4 flex-shrink-0 ${pulseIcon ? 'animate-pulse' : ''}`} />
      {isShimmer ? (
        <TextShimmer>{content}</TextShimmer>
      ) : (
        <span className="animate-fade-in">{content}</span>
      )}
    </div>
  );
};
