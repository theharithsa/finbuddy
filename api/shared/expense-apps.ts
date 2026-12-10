import { DEFAULT_INDIAN_APPS } from './catalog';

export const expenseAppsCollection = 'expenseApps';
export const maxAppLength = 80;

export function appName(value: unknown): string {
  if (typeof value !== 'string' || Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return '';
  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  return name.length <= maxAppLength ? name : '';
}

export function appKey(name: string): string {
  return name.toLowerCase();
}

const builtIns = new Map(DEFAULT_INDIAN_APPS.map((app) => [appKey(app.name), app]));

export function customApp(value: unknown): { id: string; name: string } | undefined {
  const name = appName(value);
  if (!name || builtIns.has(appKey(name))) return;
  // A fixed prefix and encoded separators keep every name in one owner-scoped document.
  const id = 'app-' + encodeURIComponent(appKey(name).replace(/[\uD800-\uDFFF]/gu, '\uFFFD'));
  return { id, name };
}

export function expensePlatforms(values: Iterable<unknown>) {
  const custom = new Map<string, string>();
  for (const value of values) {
    const item = customApp(value);
    if (item && !custom.has(item.id)) custom.set(item.id, item.name);
  }
  return [
    ...DEFAULT_INDIAN_APPS.map(({ name, category }) => ({ name, category })),
    ...Array.from(custom.values()).sort((a, b) => a.localeCompare(b, 'en-IN')).map((name) => ({ name, category: 'General' })),
  ];
}
