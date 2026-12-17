const pluralRules = new Intl.PluralRules('ru-RU');

/** Russian noun form for a count: plural(5, ['судья', 'судьи', 'судей']) → 'судей'. */
export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const rule = pluralRules.select(n);
  return rule === 'one' ? one : rule === 'few' ? few : many;
}
