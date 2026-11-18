import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { fail } from './errors.ts';

function key() {
  const secret = process.env.APP_SECRET;
  if (!secret) fail('VALIDATION', 'Máy chủ chưa có APP_SECRET trong .env nên chưa lưu được khóa dịch vụ.');
  return createHash('sha256').update(secret).digest();
}

// Khóa dịch vụ AI nằm trong database nên phải mã hóa (AES-256-GCM); dạng lưu: iv.tag.nội dung.
export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64')).join('.');
}

export function decrypt(stored: string) {
  const [iv, tag, body] = stored.split('.').map((part) => Buffer.from(part, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}
