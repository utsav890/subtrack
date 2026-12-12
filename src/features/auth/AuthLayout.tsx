import React from 'react';

export const AuthLayout: React.FC<{
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, subtitle, children, footer }) => {
  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="h-10 w-10 rounded-xl bg-[#253D32] text-white flex items-center justify-center text-sm font-semibold font-display mb-3">
            ST
          </div>
          <span className="text-sm font-semibold text-[#202522] font-display">SubTrack</span>
          <p className="text-xs text-[#59615B] mt-0.5">
            Shared subscriptions, without the awkward reminders.
          </p>
        </div>

        <div className="rounded-xl border border-[#E8EBE7] bg-white p-6 shadow-2xs">
          <div className="mb-5">
            <h1 className="text-xl font-semibold text-[#202522] font-display">{title}</h1>
            <p className="text-xs text-[#59615B] mt-1">{subtitle}</p>
          </div>
          {children}
        </div>

        {footer && <div className="text-center text-xs text-[#59615B]">{footer}</div>}
      </div>
    </div>
  );
};
