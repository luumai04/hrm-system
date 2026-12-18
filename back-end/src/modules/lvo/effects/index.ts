import type { EffectSpec } from '../../../shared/form/index.ts';
import type { ApprovalType } from '../../core/models/schema.ts';
import { leaveEffect } from './leave.ts';
import { onsiteEffect } from './onsite.ts';

export const lvoEffects: Partial<Record<ApprovalType, EffectSpec>> = { leave: leaveEffect, onsite: onsiteEffect };
