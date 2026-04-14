import crypto from 'node:crypto';

export const randomId = (): string => crypto.randomUUID();

export const randomDigits = (length: number): string => {
  let out = '';
  while (out.length < length) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out.slice(0, length);
};

export const randomToken = (): string => crypto.randomBytes(32).toString('hex');

export const sha256 = (input: string): string =>
  crypto.createHash('sha256').update(input).digest('hex');
