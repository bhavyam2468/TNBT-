import React from 'react';

interface TextShimmerProps {
  children: React.ReactNode;
  className?: string;
  duration?: number;
}

export const TextShimmer: React.FC<TextShimmerProps> = ({
  children,
  className = '',
  duration = 2,
}) => {
  return (
    <p
      className={`animate-shimmer bg-clip-text text-transparent bg-[linear-gradient(110deg,theme(colors.zinc.400),45%,theme(colors.zinc.100),55%,theme(colors.zinc.400))] bg-[length:250%_100%] ${className}`}
      style={{ animationDuration: `${duration}s` }}
    >
      {children}
    </p>
  );
};
