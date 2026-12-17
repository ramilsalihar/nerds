import { describe, expect, it } from 'vitest';
import { russianValidationMessages } from './validation-messages.js';

describe('russianValidationMessages', () => {
  it('labels the field and keeps the limit from the default message', () => {
    expect(
      russianValidationMessages([
        { property: 'password', constraints: { minLength: 'password must be longer than or equal to 8 characters' } },
        { property: 'email', constraints: { isEmail: 'email must be an email' } },
      ]),
    ).toEqual(['Пароль: не короче 8 символов', 'Эл. почта: некорректный адрес']);
  });

  it('reports array items under the array label', () => {
    expect(
      russianValidationMessages([
        {
          property: 'criteria',
          children: [{ property: '0', children: [{ property: 'weight', constraints: { min: 'weight must not be less than 1' } }] }],
        },
      ]),
    ).toEqual(['Вес: не меньше 1']);
  });

  it('falls back for unknown fields and rules', () => {
    expect(russianValidationMessages([{ property: 'mystery', constraints: { isFancy: 'nope' } }])).toEqual(['mystery: некорректное значение']);
  });
});
