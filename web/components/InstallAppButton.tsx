'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallAppButtonProps {
  variant?: 'footer' | 'menu';
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        d="M10 3.5v8.25m0 0l-3-3m3 3l3-3M4 14.5v1.25A1.25 1.25 0 0 0 5.25 17h9.5A1.25 1.25 0 0 0 16 15.75V14.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function InstallAppButton({ variant = 'footer' }: InstallAppButtonProps) {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      return;
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => setPromptEvent(null);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (!promptEvent) {
    return null;
  }

  async function handleInstall() {
    if (!promptEvent) {
      return;
    }
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        setPromptEvent(null);
      }
    } catch {
      setPromptEvent(null);
    }
  }

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={() => void handleInstall()}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-sky-400/20 bg-sky-400/10 px-3 text-left text-[15px] font-medium text-sky-100 transition-colors hover:bg-sky-400/15"
      >
        <span className="flex items-center gap-2.5">
          <DownloadIcon />
          Install SolGuard app
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-sky-300">
          Android
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleInstall()}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 text-[12px] font-medium text-slate-200 transition-colors hover:border-white/20 hover:bg-white/10 hover:text-white"
    >
      <DownloadIcon />
      Install app
    </button>
  );
}

export default InstallAppButton;
