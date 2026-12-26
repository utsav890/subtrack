type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

export type PwaInstallState = 'installable' | 'ios-instructions' | 'installed' | 'unsupported';

let deferredPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIosDevice() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

let installState: PwaInstallState = isInstalled()
  ? 'installed'
  : isIosDevice()
    ? 'ios-instructions'
    : 'unsupported';

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event as InstallPromptEvent;
  installState = 'installable';
  notifyListeners();
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  installState = 'installed';
  notifyListeners();
});

export function getPwaInstallState() {
  return installState;
}

export function subscribeToPwaInstall(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function promptPwaInstall() {
  if (!deferredPrompt) {
    throw new Error('The install prompt is no longer available. Use your browser menu to install SubTrack.');
  }

  const prompt = deferredPrompt;
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  deferredPrompt = null;
  installState = outcome === 'accepted' ? 'installed' : 'unsupported';
  notifyListeners();
  return outcome;
}
