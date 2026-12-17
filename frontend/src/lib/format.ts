export const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD' })

export function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const minutes = Math.round(diffMs / 60_000)
  if (minutes < 1) return 'только что'
  if (minutes < 60) return `${minutes} мин назад`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} ч назад`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} дн назад`
  const months = Math.round(days / 30)
  return `${months} мес назад`
}

const pluralRules = new Intl.PluralRules('ru-RU')

/** Russian noun form for a count: plural(5, ['лайк', 'лайка', 'лайков']) → 'лайков'. */
export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const rule = pluralRules.select(n)
  return rule === 'one' ? one : rule === 'few' ? few : many
}
