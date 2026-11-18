import type { Actor } from './shared/actor.ts';

declare global {
  namespace Express {
    interface Request {
      // requireLogin bảo đảm có user trước khi vào route nghiệp vụ.
      user: Actor;
      sessionHash?: string;
    }
  }
}
