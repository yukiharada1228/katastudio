export async function load(lang: string): Promise<unknown[]> {
  const lazy = await import('./lazy.ts');
  const locale: unknown = await import(`./locale/${lang}.ts`);
  const name = './lazy.ts';
  const again: unknown = await import(name);
  return [lazy.lazy, locale, again];
}
