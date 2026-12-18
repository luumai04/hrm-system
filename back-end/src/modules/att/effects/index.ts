import type { ApprovalType, EffectDef } from '../../core/index.ts';
import { adjustmentEffect } from './adjustment.ts';
import { lateEarlyEffect } from './late-early.ts';
import { otEffect } from './ot.ts';
import { shiftChangeEffect } from './shift-change.ts';

export const attEffects: Partial<Record<ApprovalType, EffectDef>> = { ot: otEffect, adjustment: adjustmentEffect, 'shift-change': shiftChangeEffect, 'late-early': lateEarlyEffect };
