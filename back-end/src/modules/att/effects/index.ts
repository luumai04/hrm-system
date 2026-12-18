import type { EffectSpec } from '../../../shared/form/index.ts';
import type { ApprovalType } from '../../core/models/schema.ts';
import { adjustmentEffect } from './adjustment.ts';
import { lateEarlyEffect } from './late-early.ts';
import { otEffect } from './ot.ts';
import { shiftChangeEffect } from './shift-change.ts';

export const attEffects: Partial<Record<ApprovalType, EffectSpec>> = { ot: otEffect, adjustment: adjustmentEffect, 'shift-change': shiftChangeEffect, 'late-early': lateEarlyEffect };
