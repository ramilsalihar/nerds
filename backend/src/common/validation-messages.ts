import { BadRequestException, type ValidationError } from '@nestjs/common';

// The UI is in Russian and shows API errors as-is, so request validation
// errors are rewritten from class-validator's English defaults.

const FIELD: Record<string, string> = {
  avatarUrl: 'Аватар',
  bands: 'Шкала оценок',
  bio: 'О себе',
  body: 'Комментарий',
  className: 'Класс / поток',
  code: 'Код',
  criteria: 'Критерии',
  criterionId: 'Критерий',
  date: 'Дата',
  deckUrl: 'Презентация',
  deployed: 'Запущен',
  description: 'Описание',
  email: 'Эл. почта',
  emphasis: 'Главное',
  force: 'Принудительно',
  from: 'Начало диапазона',
  goal: 'Цель',
  graduationYear: 'Год выпуска',
  imageUrls: 'Скриншоты',
  intoJudgeId: 'Судья',
  judgeId: 'Судья',
  label: 'Описание оценки',
  liveUrl: 'Ссылка на демо',
  location: 'Место',
  maxLikesPerViewer: 'Лайков на зрителя',
  maxScore: 'Макс. оценка',
  name: 'Имя',
  notes: 'Заметки',
  password: 'Пароль',
  photoUrl: 'Фото',
  pitchNote: 'Подпись к питчу',
  portfolioLinks: 'Ссылки',
  presenterId: 'Выступающие',
  presenterIds: 'Выступающие',
  projectId: 'Проект',
  repoUrl: 'Ссылка на репозиторий',
  revenueAmount: 'Выручка',
  skills: 'Навыки',
  status: 'Статус',
  studentId: 'Студент',
  studentIds: 'Студенты',
  text: 'Текст',
  title: 'Название',
  to: 'Конец диапазона',
  type: 'Тип проекта',
  usersCount: 'Число пользователей',
  value: 'Оценка',
  videoUrl: 'Ссылка на видео',
  weight: 'Вес',
};

// Keyed by class-validator constraint name; n is the limit from the default message.
const RULE: Record<string, (n: string) => string> = {
  isString: () => 'должно быть текстом',
  isNotEmpty: () => 'обязательное поле',
  isDefined: () => 'обязательное поле',
  maxLength: (n) => `не длиннее ${n} символов`,
  minLength: (n) => `не короче ${n} символов`,
  isUrl: () => 'нужна корректная ссылка (https://…)',
  isArray: () => 'должно быть списком',
  min: (n) => `не меньше ${n}`,
  max: (n) => `не больше ${n}`,
  isInt: () => 'должно быть целым числом',
  isNumber: () => 'должно быть числом',
  arrayMaxSize: (n) => `не больше ${n} элементов`,
  arrayMinSize: (n) => `минимум ${n}`,
  isEnum: () => 'недопустимое значение',
  isEmail: () => 'некорректный адрес',
  isBoolean: () => 'должно быть да или нет',
  isDateString: () => 'некорректная дата',
  whitelistValidation: () => 'лишнее поле',
};

const limitOf = (message: string) => message.match(/-?\d+(?:\.\d+)?/)?.[0] ?? '';

export function russianValidationMessages(errors: ValidationError[], parentLabel?: string): string[] {
  const messages: string[] = [];
  for (const error of errors) {
    // Array items ("0", "1", …) report under the array's own label.
    const label = /^\d+$/.test(error.property) && parentLabel ? parentLabel : (FIELD[error.property] ?? error.property);
    for (const [key, message] of Object.entries(error.constraints ?? {})) {
      const rule = RULE[key];
      messages.push(`${label}: ${rule ? rule(limitOf(message)) : 'некорректное значение'}`);
    }
    if (error.children?.length) messages.push(...russianValidationMessages(error.children, label));
  }
  return messages;
}

export function russianValidationException(errors: ValidationError[]) {
  return new BadRequestException(russianValidationMessages(errors));
}
