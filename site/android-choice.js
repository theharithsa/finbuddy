// Shared by the static Hosting homepage and the React entry point.
(() => {
  const route = location.pathname.replace(/\/$/, '') || '/';
  if (!['/', '/app', '/signin'].includes(route) ||
      !/Android/i.test(navigator.userAgent) || /; wv\)/.test(navigator.userAgent) ||
      !window.matchMedia('(display-mode: browser)').matches ||
      window.top !== window || !window.HTMLDialogElement?.prototype.showModal ||
      document.querySelector('meta[name="finbuddy-environment"]')?.content !== 'prod') return;

  // Never intercept email links, demos, invitations, shortcuts or fragment navigation.
  const unavailable = location.search === '?android=unavailable';
  if (location.hash || (location.search && !unavailable)) return;
  const key = 'finbuddy.continueInBrowser';
  try {
    if (!unavailable && sessionStorage.getItem(key)) return;
  } catch {
    // The current page still works when browser storage is disabled.
  }

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/android-choice.css';
  css.onload = () => {
    if (location.hash || (!unavailable && location.search) || document.querySelector('dialog[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'fb-choice';
    dialog.setAttribute('aria-labelledby', 'fb-choice-title');
    dialog.setAttribute('aria-describedby', 'fb-choice-help');
    dialog.innerHTML = `
      <div class="fb-choice-art" aria-hidden="true">
        <svg viewBox="0 0 216 112" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <g transform="rotate(-10 80 56)">
            <rect x="28" y="22" width="116" height="80" rx="12" fill="var(--choice-soft)"/>
            <path d="M28 40h116M40 31h1m6 0h1m6 0h1M42 56h44M42 66h32M42 76h18"/>
          </g>
          <g transform="rotate(9 146 54)">
            <rect x="115" y="5" width="60" height="100" rx="13" fill="var(--choice-paper)"/>
            <path d="M139 14h12m-14 82h16"/>
          </g>
          <path d="M89 4v12m-6-6h12M192 60v16m-8-8h16"/>
        </svg>
        <span></span>
      </div>
      <h2 id="fb-choice-title" tabindex="-1" autofocus>Open FinBuddy</h2>
      <p id="fb-choice-help">Already installed FinBuddy? Open the app or stay in your browser.</p>
      <a class="fb-choice-native">
        <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>
        <span>Open Android app</span>
      </a>
      <button type="button" class="fb-choice-web">
        <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M3 12h18"/></svg>
        Continue in browser
      </button>
      <a class="fb-choice-store" href="https://play.google.com/store/apps/details?id=app.myfinbuddy.android">Get FinBuddy on Google Play</a>`;
    const open = dialog.querySelector('.fb-choice-native');
    const help = dialog.querySelector('p');
    const fallback = new URL(route + '?android=unavailable', location.origin);
    open.href = 'intent://open/app#Intent;scheme=finbuddy;package=app.myfinbuddy.android;S.browser_fallback_url=' +
      encodeURIComponent(fallback.href) + ';end';
    if (unavailable) {
      history.replaceState(history.state, '', route);
      dialog.querySelector('h2').textContent = 'App didn’t open?';
      help.textContent = 'Install or update FinBuddy, or continue here without the app.';
      open.querySelector('span').textContent = 'Try opening again';
      dialog.classList.add('fb-choice-retry');
      open.before(dialog.querySelector('button'));
    } else {
      // Some browsers ignore intent URLs. Keep the browser action usable in that case.
      open.addEventListener('click', () => {
        help.textContent = 'If the app doesn’t open, update FinBuddy or continue in your browser.';
      });
    }
    // The dialog close event is queued and can be lost during immediate navigation.
    function continueInBrowser() {
      try { sessionStorage.setItem(key, '1'); } catch { /* Tab storage is optional. */ }
      dialog.close();
      dialog.remove();
    }
    dialog.querySelector('button').addEventListener('click', continueInBrowser);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      continueInBrowser();
    });
    document.body.append(dialog);
    dialog.showModal();
  };
  document.head.append(css);
})();
