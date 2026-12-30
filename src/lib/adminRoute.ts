export function isStandalonePwaMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function isAdminUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  const searchAdmin = new URLSearchParams(window.location.search).get('admin') === '1';
  return (
    pathname === '/admin' ||
    pathname.endsWith('/admin') ||
    hash === '#/admin' ||
    hash === '#admin' ||
    searchAdmin
  );
}

export function isInitialAdminRoute(): boolean {
  return isAdminUrl() || isStandalonePwaMode();
}

export function syncAdminPwaHeadTags(isAdmin: boolean): void {
  if (typeof document === 'undefined') return;

  const existingManifest = document.querySelector<HTMLLinkElement>(
    'link[rel="manifest"][data-admin-pwa-manifest="true"]'
  );
  const existingMetas = document.querySelectorAll<HTMLMetaElement>(
    'meta[data-admin-pwa-meta="true"]'
  );

  if (isAdmin) {
    document.title = 'داشبۆردی ئەدمین - یەکێتی قوتابیان و لاوان';

    if (!existingManifest) {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/admin-manifest.webmanifest';
      link.setAttribute('data-admin-pwa-manifest', 'true');
      document.head.appendChild(link);
    }

    if (existingMetas.length === 0) {
      const metaEntries: Array<[string, string]> = [
        ['mobile-web-app-capable', 'yes'],
        ['apple-mobile-web-app-capable', 'yes'],
        ['apple-mobile-web-app-status-bar-style', 'default'],
        ['apple-mobile-web-app-title', 'ئەدمین خەبات'],
      ];
      for (const [name, content] of metaEntries) {
        const meta = document.createElement('meta');
        meta.name = name;
        meta.content = content;
        meta.setAttribute('data-admin-pwa-meta', 'true');
        document.head.appendChild(meta);
      }
    }
  } else {
    document.title = 'فۆرمی ئەندامگیری - یەکێتی قوتابیان و لاوانی دیموکراتی کوردستان';
    existingManifest?.remove();
    existingMetas.forEach((m) => m.remove());
  }
}
