import { HttpErrorResponse } from '@angular/common/http';
import { AdminAgentWithProfile } from '../../../core/services/admin.service';

/**
 * An agent's verification as admins need to see it. "partial" means an earlier verification only
 * half went through: the account and the profile customers search by disagree. Re-verify fixes it.
 */
export type AgentVerificationState = 'verified' | 'partial' | 'pending' | 'unverified';

export function agentVerificationState(agent: AdminAgentWithProfile): AgentVerificationState {
  const account = !!agent.is_agent_verified;
  const profile = !!agent.agent_profile?.is_verified;
  if (account && profile) return 'verified';
  if (account || profile) return 'partial';
  return agent.agent_verification_requested_at ? 'pending' : 'unverified';
}

export const AGENT_VERIFICATION_LABELS: Record<AgentVerificationState, { text: string; hint: string; icon: string; pill: string }> = {
  verified: {
    text: 'Verified', hint: '', icon: 'fa-solid fa-circle-check text-green-500',
    pill: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  },
  partial: {
    text: 'Partly verified',
    hint: 'An earlier verification did not fully go through, so customers may not find this agent. Re-verify to fix it.',
    icon: 'fa-solid fa-triangle-exclamation text-amber-500',
    pill: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  },
  pending: {
    text: 'Pending verification', hint: 'The agent has requested verification.', icon: 'fa-solid fa-clock text-yellow-500',
    pill: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  },
  unverified: {
    text: 'Not verified', hint: '', icon: 'fa-solid fa-circle-exclamation text-gray-400',
    pill: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
  },
};

/** Label for the admin action: re-apply for agents already (partly) verified, verify otherwise. */
export function reverifyActionLabel(state: AgentVerificationState): string {
  return state === 'verified' || state === 'partial' ? 'Re-verify' : 'Verify now';
}

/** The API's explanation (e.g. which profile details are missing), or a fallback. */
export function verificationErrorMessage(err: HttpErrorResponse, fallback = 'Failed to verify agent'): string {
  if (err.status === 0) return 'Cannot reach the server. Check your connection and try again.';
  return typeof err.error?.message === 'string' && err.error.message ? err.error.message : fallback;
}
