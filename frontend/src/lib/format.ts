import { t, locale } from './language'
export const money = (minor: number) =>
  new Intl.NumberFormat(locale(), {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 2,
  }).format(minor / 100)

export const date = (value: string) =>
  new Intl.DateTimeFormat(locale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))

export const accountType: Record<string, string> = {
  get card() {
    return t('Карта')
  },
  get cash() {
    return t('Наличные')
  },
  get savings() {
    return t('Накопления')
  },
  get investment() {
    return t('Инвестиции')
  },
  get other() {
    return t('Другой')
  },
}
