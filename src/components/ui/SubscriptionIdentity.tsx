import React from 'react';
import { Play, Music, Film, Cloud, Tv } from 'lucide-react';

export interface SubscriptionIdentityProps {
  name: string;
  provider?: string;
  subtitle?: string;
  size?: 'sm' | 'md';
  className?: string;
}

function getProviderIcon(name: string, provider?: string) {
  const key = `${name} ${provider || ''}`.toLowerCase();
  if (key.includes('youtube')) return <Play className="h-4 w-4 text-[#253D32]" />;
  if (key.includes('spotify') || key.includes('apple music'))
    return <Music className="h-4 w-4 text-[#253D32]" />;
  if (key.includes('netflix') || key.includes('prime'))
    return <Film className="h-4 w-4 text-[#253D32]" />;
  if (key.includes('icloud') || key.includes('google one') || key.includes('drive'))
    return <Cloud className="h-4 w-4 text-[#253D32]" />;
  return <Tv className="h-4 w-4 text-[#253D32]" />;
}

export const SubscriptionIdentity: React.FC<SubscriptionIdentityProps> = ({
  name,
  provider,
  subtitle,
  size = 'md',
  className = '',
}) => {
  return (
    <div className={`flex items-center gap-3 min-w-0 ${className}`}>
      <div
        className={[
          'rounded-lg bg-[#E6F1E9] border border-[#C8E2D0] flex items-center justify-center shrink-0',
          size === 'sm' ? 'h-8 w-8' : 'h-10 w-10',
        ].join(' ')}
      >
        {getProviderIcon(name, provider)}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#202522] truncate" title={name}>{name}</p>
        {subtitle && (
          <p className="text-xs text-[#59615B] truncate" title={subtitle}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
