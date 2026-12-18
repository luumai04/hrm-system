import type { ApprovalType, EffectDef } from '../../core/index.ts';
import { leaveEffect } from './leave.ts';
import { onsiteEffect } from './onsite.ts';

export const lvoEffects: Partial<Record<ApprovalType, EffectDef>> = { leave: leaveEffect, onsite: onsiteEffect };
