import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, finalize } from 'rxjs';
import { TableColumn } from '../../../shared/data-table/data-table';
import { AdminAgentWithProfile, AdminService } from '../../../core/services/admin.service';
import { AgentService } from '../../../core/services/agent.service';
import { ToastService } from '../../../core/services/toast.service';
import { Agent } from '../../../core/interfaces/auth.interface';
import { Address } from '../../../core/services/address.service';
import { AdminAccountForm } from '../shared/account-form/account-form';
import { AdminAgentProfileEditor } from './agent-profile-editor/agent-profile-editor';
import { AGENT_TRANSPORT_OPTIONS } from '../../../shared/agent-profile/agent-profile-fields';
import {
  AGENT_VERIFICATION_LABELS, AgentVerificationState, agentVerificationState, reverifyActionLabel, verificationErrorMessage,
} from './agent-verification';

/** view = read-only details, account = name/phone/location, profile = the agent profile form. */
export type AgentModalMode = 'none' | 'view' | 'account' | 'profile';

const STATUS_BADGES: Record<AgentVerificationState, { text: string; class: string }> = {
  verified: { text: 'Verified', class: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' },
  partial: { text: 'Partly verified', class: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
  pending: { text: 'Pending', class: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300' },
  unverified: { text: 'Not verified', class: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300' },
};

@Component({
  selector: 'app-admin-agents',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminAccountForm, AdminAgentProfileEditor],
  templateUrl: './agents.html',
  styleUrl: './agents.css'
})
export class AdminAgents implements OnInit {
  activeTab = signal<'all' | 'pending'>('all');
  agents = signal<AdminAgentWithProfile[]>([]);
  pendingAgents = signal<Agent[]>([]);
  loading = signal(true);
  currentPage = signal(1);
  lastPage = signal(1);
  total = signal(0);
  searchQuery = signal('');
  modalMode = signal<AgentModalMode>('none');
  selectedAgent = signal<AdminAgentWithProfile | null>(null);
  /** Full record for the details view, including the agent's addresses. */
  detailLoading = signal(false);
  detailError = signal('');

  columns: TableColumn[] = [
    { key: 'id', label: 'ID' },
    { key: 'firstname', label: 'Name', format: (v, row) => `${row.firstname || ''} ${row.lastname || ''}`.trim() || row.email },
    { key: 'email', label: 'Email' },
    { key: 'region', label: 'Region' },
    { key: 'is_agent_verified', label: 'Status', badge: (_v, row) => STATUS_BADGES[agentVerificationState(row)] },
    { key: 'created_at', label: 'Joined', format: (v) => v ? new Date(v).toLocaleDateString() : '-' },
  ];

  constructor(
    private adminService: AdminService,
    private agentService: AgentService,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    this.loadAgents();
    this.loadPending();
  }

  // Custom table helpers
  getCellValue(col: TableColumn, row: any): string {
    const value = this.getNestedValue(row, col.key);
    if (col.format) {
      return col.format(value, row);
    }
    return value !== null && value !== undefined ? String(value) : '-';
  }

  getBadge(col: TableColumn, row: any) {
    if (!col.badge) return null;
    const value = this.getNestedValue(row, col.key);
    return col.badge(value, row);
  }

  private getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((o, p) => o?.[p], obj);
  }

  // Only the latest list request may update the page, so an older, slower response can
  // never put back a status that has just changed.
  private agentsRequest?: Subscription;
  private pendingRequest?: Subscription;

  loadAgents(): void {
    this.loading.set(true);
    this.agentsRequest?.unsubscribe();
    this.agentsRequest = this.adminService.getAgents({
      page: this.currentPage(),
      per_page: 15,
      search: this.searchQuery() || undefined,
    }).subscribe({
      next: res => {
        this.agents.set(res.data || []);
        this.currentPage.set(res.current_page || 1);
        this.lastPage.set(res.last_page || 1);
        this.total.set(res.total || 0);
        this.loading.set(false);
      },
      error: () => {
        this.toastService.error('Failed to load agents');
        this.loading.set(false);
      }
    });
  }

  loadPending(): void {
    this.pendingRequest?.unsubscribe();
    this.pendingRequest = this.agentService.getPendingVerifications().subscribe({
      next: (agents) => {
        this.pendingAgents.set(agents);
      },
      error: () => this.toastService.error('Failed to load pending verifications')
    });
  }

  /** Agent whose Verify/Reject request is in flight: blocks double clicks and shows progress. */
  reviewing = signal<{ id: number; action: 'verify' | 'reject' } | null>(null);

  isReviewing(agent: Agent, action?: 'verify' | 'reject'): boolean {
    const current = this.reviewing();
    return !!current && current.id === agent.id && (!action || current.action === action);
  }

  onVerify(agent: Agent): void {
    if (this.reviewing()) return;
    this.reviewing.set({ id: agent.id, action: 'verify' });
    this.agentService.verifyAgent(agent.id).pipe(finalize(() => this.reviewing.set(null))).subscribe({
      next: res => {
        this.toastService.success(res.message || 'Agent verified successfully');
        // Show the result right away; the reloads below confirm it from the server.
        const verifiedAt = new Date().toISOString();
        this.pendingAgents.update(list => list.filter(a => a.id !== agent.id));
        this.agents.update(list => list.map(a => a.id === agent.id
          ? { ...a, is_agent_verified: true, agent_verified_at: a.agent_verified_at || verifiedAt, agent_profile: a.agent_profile ? { ...a.agent_profile, is_verified: true } : a.agent_profile }
          : a));
        this.refreshLists();
      },
      error: (err: HttpErrorResponse) => {
        this.toastService.error(this.apiMessage(err, 'Failed to verify agent'));
        // The request may have gone through before the error (e.g. a timeout): show what the server has.
        this.refreshLists();
      }
    });
  }

  onReject(agent: Agent): void {
    if (this.reviewing()) return;
    const reason = prompt('Reason for rejection?')?.trim();
    if (!reason) return;
    this.reviewing.set({ id: agent.id, action: 'reject' });
    this.agentService.rejectAgent(agent.id, reason).pipe(finalize(() => this.reviewing.set(null))).subscribe({
      next: () => {
        this.toastService.success('Agent verification rejected');
        this.pendingAgents.update(list => list.filter(a => a.id !== agent.id));
        this.agents.update(list => list.map(a => a.id === agent.id ? { ...a, agent_verification_requested_at: null } : a));
        this.refreshLists();
      },
      error: (err: HttpErrorResponse) => {
        this.toastService.error(this.apiMessage(err, 'Failed to reject agent'));
        this.refreshLists();
      }
    });
  }

  private refreshLists(): void {
    this.loadAgents();
    this.loadPending();
  }

  private apiMessage(err: HttpErrorResponse, fallback: string): string {
    return verificationErrorMessage(err, fallback);
  }

  // ── Re-verify (Agent Details) ────────────────────────────────────

  readonly verificationLabels = AGENT_VERIFICATION_LABELS;
  readonly verificationState = agentVerificationState;
  readonly reverifyActionLabel = reverifyActionLabel;
  /** Agent being re-verified from the details view. */
  reverifying = signal<number | null>(null);

  /** Re-applies verification, e.g. when an earlier one left the agent hidden from customers. */
  onReverify(agent: AdminAgentWithProfile): void {
    if (this.reverifying() !== null) return;
    this.reverifying.set(agent.id);
    this.adminService.reverifyAgent(agent.id).pipe(finalize(() => this.reverifying.set(null))).subscribe({
      next: res => {
        this.toastService.success(res.message || 'Agent verified');
        this.applyAgentUpdate(res.data.agent);
        this.refreshLists();
      },
      error: (err: HttpErrorResponse) => {
        this.toastService.error(this.apiMessage(err, 'Failed to re-verify agent'));
        this.refreshLists();
      },
    });
  }

  /** Called when the profile editor re-verified the agent. */
  onEditorReverified(agent: AdminAgentWithProfile): void {
    this.applyAgentUpdate(agent);
    this.refreshLists();
  }

  // ── Remove verification (Agent Details) ─────────────────────────

  /** Agent whose "remove verification" form is open. */
  unverifyFormFor = signal<number | null>(null);
  unverifying = signal(false);
  unverifyReason = '';

  startUnverify(agent: AdminAgentWithProfile): void {
    this.unverifyReason = '';
    this.unverifyFormFor.set(agent.id);
  }

  cancelUnverify(): void {
    this.unverifyFormFor.set(null);
    this.unverifyReason = '';
  }

  /** The agent goes back to "not verified" and has to request verification again. */
  confirmUnverify(agent: AdminAgentWithProfile): void {
    if (this.unverifying()) return;
    const reason = this.unverifyReason.trim();
    if (reason.length < 3) {
      this.toastService.error('Give a short reason for removing the verification.');
      return;
    }
    this.unverifying.set(true);
    this.adminService.unverifyAgent(agent.id, reason).pipe(finalize(() => this.unverifying.set(false))).subscribe({
      next: res => {
        this.toastService.success(res.message || 'Verification removed');
        this.applyAgentUpdate(res.data.agent);
        this.cancelUnverify();
        this.refreshLists();
      },
      error: (err: HttpErrorResponse) => {
        this.toastService.error(this.apiMessage(err, 'Failed to remove the verification'));
        this.refreshLists();
      },
    });
  }

  /** Show the new status at once in the open details and the list (addresses already loaded are kept). */
  private applyAgentUpdate(updated: AdminAgentWithProfile): void {
    const merge = (agent: AdminAgentWithProfile): AdminAgentWithProfile =>
      ({ ...agent, ...updated, addresses: updated.addresses ?? agent.addresses });
    const selected = this.selectedAgent();
    if (selected?.id === updated.id) this.selectedAgent.set(merge(selected));
    this.agents.update(list => list.map(agent => agent.id === updated.id ? merge(agent) : agent));
    this.pendingAgents.update(list => list.filter(agent => agent.id !== updated.id));
  }

  onSearch(): void {
    this.currentPage.set(1);
    this.loadAgents();
  }

  prevPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.update(p => p - 1);
      this.loadAgents();
    }
  }

  nextPage(): void {
    if (this.currentPage() < this.lastPage()) {
      this.currentPage.update(p => p + 1);
      this.loadAgents();
    }
  }

  openModal(agent: AdminAgentWithProfile, mode: Exclude<AgentModalMode, 'none'>): void {
    this.selectedAgent.set(agent);
    this.modalMode.set(mode);
    if (mode === 'view' && !agent.addresses) this.loadDetails(agent.id);
  }

  loadDetails(id: number): void {
    this.detailLoading.set(true);
    this.detailError.set('');
    this.adminService.getAgentProfile(id).subscribe({
      next: agent => {
        // Ignore a late answer for an agent whose details were closed or switched.
        if (this.selectedAgent()?.id === id) this.selectedAgent.set(agent);
        this.detailLoading.set(false);
      },
      error: () => {
        this.detailError.set("Could not load this agent's addresses.");
        this.detailLoading.set(false);
      }
    });
  }

  /** The agent's addresses grouped like on the agent's own profile page; empty groups are skipped in the template. */
  addressGroups(agent: AdminAgentWithProfile): { title: string; icon: string; items: Address[] }[] {
    const addresses = agent.addresses || [];
    return [
      { title: 'Local addresses (Tanzania)', icon: 'fa-solid fa-house', items: addresses.filter(a => a.address_type === 'local') },
      { title: 'Abroad receiving addresses', icon: 'fa-solid fa-warehouse', items: addresses.filter(a => a.address_type === 'abroad') },
      // Addresses saved before local/abroad categories existed.
      { title: 'Other addresses', icon: 'fa-solid fa-location-dot', items: addresses.filter(a => a.address_type !== 'local' && a.address_type !== 'abroad') },
    ];
  }

  closeModal(): void {
    this.modalMode.set('none');
    this.selectedAgent.set(null);
    this.detailLoading.set(false);
    this.detailError.set('');
    this.cancelUnverify();
  }

  onSaved(): void {
    this.closeModal();
    this.loadAgents();
  }

  modalTitle(): string {
    switch (this.modalMode()) {
      case 'view': return 'Agent Details';
      case 'account': return 'Edit Account Details';
      case 'profile': return 'Edit Agent Profile';
      default: return '';
    }
  }

  locationOf(agent: AdminAgentWithProfile): string {
    return [agent.district, agent.region].filter(Boolean).join(', ') || '-';
  }

  listOrDash(values: string[] | null | undefined): string {
    return Array.isArray(values) && values.length ? values.join(', ') : '-';
  }

  transportSummary(values: string[] | null | undefined): string {
    const labels = (Array.isArray(values) ? values : [])
      .map(value => AGENT_TRANSPORT_OPTIONS.find(option => option.value === value)?.label || value);
    return this.listOrDash(labels);
  }
}
