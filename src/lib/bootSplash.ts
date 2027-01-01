let dismissed = false;

/**
 * Fade out the inline boot splash from index.html and remove it from the DOM.
 * Safe to call more than once and when the splash is not present.
 */
export function dismissBootSplash(): void {
  if (dismissed || typeof document === 'undefined') return;
  dismissed = true;

  const splash = document.getElementById('boot-splash');
  if (!splash) return;

  splash.classList.add('boot-splash--hidden');

  const remove = () => {
    if (splash.parentNode) splash.parentNode.removeChild(splash);
  };

  splash.addEventListener('transitionend', remove, { once: true });
  // Fallback for browsers or reduced-motion states that skip transitionend.
  window.setTimeout(remove, 650);
}
