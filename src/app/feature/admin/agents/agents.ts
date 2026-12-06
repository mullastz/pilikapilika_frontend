import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TableColumn } from '../../../shared/data-table/data-table';
import { AdminAgentWithProfile, AdminService } from '../../../core/services/admin.service';
import { AgentService } from '../../../core/services/agent.service';
import { ToastService } from '../../../core/services/toast.service';
import { Agent } from '../../../core/interfaces/auth.interface';
import { Address } from '../../../core/services/address.service';
import { AdminAccountForm } from '../shared/account-form/account-form';
import { AdminAgentProfileEditor } from './agent-profile-editor/agent-profile-editor';
import { AGENT_TRANSPORT_OPTIONS } from '../../../shared/agent-profile/agent-profile-fields';

/** view = read-only details, account = name/phone/location, profile = the agent profile form. */
export type AgentModalMode = 'none' | 'view' | 'account' | 'profile';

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
    { key: 'is_agent_verified', label: 'Status', badge: (v, row) => v
      ? { text: 'Verified', class: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' }
      : row?.agent_verification_requested_at
        ? { text: 'Pending', class: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300' }
        : { text: 'Not verified', class: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300' }
    },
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

  loadAgents(): void {
    this.loading.set(true);
    this.adminService.getAgents({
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
    this.agentService.getPendingVerifications().subscribe({
      next: (agents) => {
        this.pendingAgents.set(agents);
      },
      error: () => this.toastService.error('Failed to load pending verifications')
    });
  }

  onVerify(agent: Agent): void {
    this.agentService.verifyAgent(agent.id).subscribe({
      next: () => {
        this.toastService.success('Agent verified successfully');
        this.loadAgents();
        this.loadPending();
      },
      error: () => this.toastService.error('Failed to verify agent')
    });
  }

  onReject(agent: Agent): void {
    const reason = prompt('Reason for rejection?');
    if (!reason) return;
    this.agentService.rejectAgent(agent.id, reason).subscribe({
      next: () => {
        this.toastService.success('Agent verification rejected');
        this.loadAgents();
        this.loadPending();
      },
      error: () => this.toastService.error('Failed to reject agent')
    });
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
