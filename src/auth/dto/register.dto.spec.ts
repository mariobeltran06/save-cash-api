import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RegisterDto } from './register.dto.js';

const VALID = {
  name: 'Ana Pérez',
  email: 'ana@example.com',
  password: 'una frase larga y facil',
};

const parse = (body: object) => {
  const dto = plainToInstance(RegisterDto, body);
  return {
    dto,
    invalid: validateSync(dto).map(({ property }) => property),
  };
};

describe('RegisterDto', () => {
  it('normalizes the name and the email, and leaves the password as typed', () => {
    const password = ' Con Espacios ';
    const { dto, invalid } = parse({
      name: ' Ana Pérez ',
      email: ' ANA@Example.com ',
      password,
    });

    expect(invalid).toEqual([]);
    expect(dto).toEqual({ ...VALID, password });
  });

  it.each([
    ['name', ' '],
    ['name', 123],
    ['name', 'a'.repeat(101)],
    ['name', 'nul\u0000'],
    ['email', 'ana'],
    ['email', undefined],
    ['password', '9 letters'],
    ['password', 'a'.repeat(129)],
    ['password', ['una frase larga y facil']],
  ])('rejects an invalid %s', (property, value) => {
    expect(parse({ ...VALID, [property]: value }).invalid).toEqual([property]);
  });
});
