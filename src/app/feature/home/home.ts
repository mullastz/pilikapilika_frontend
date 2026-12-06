import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AgentFollowService } from '../../core/services/agent-follow.service';
import { CustomerInviteService } from '../../core/services/customer-invite.service';
import { AddressService, abroadAddressesMissingCountry } from '../../core/services/address.service';
import { Component, OnInit, ChangeDetectorRef, DestroyRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { AgentService } from '../../core/services/agent.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { Shipment } from '../../core/services/shipment.service';
import { QrCodeService } from '../../core/services/qr-code.service';
import { ProfileCompletionService, ProfileAnalysis } from '../../core/services/profile-completion.service';
import { Agent, User } from '../../core/interfaces/auth.interface';
import { resolveImageUrl } from '../../core/utils/image-url.util';
import { formatAgentPrice } from '../../core/utils/agent-price.util';
import { Shipping } from '../shipping/shipping';
import { Footer } from '../../shared/footer/footer';
import { Header } from '../../shared/header/header';
import { ProfileCompletionPopup } from '../../shared/components/profile-completion-popup/profile-completion-popup';
import {
  localizeShipmentLabel,
  getShipmentProgress,
  getShipmentProgressColor,
  getShipmentStageLabel,
  getProgressStages,
  formatShipmentStatus,
  getStatusBadgeClass,
  ProgressStage,
} from '../../core/helpers/shipment-progress.helper';


@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterModule, Footer, Header, ProfileCompletionPopup, Shipping],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements OnInit {
  readonly getAgentPrice = formatAgentPrice;
  currentUser: User | null = null;
  isLoggedIn = false;

  agentPhoto(agent: Agent): string {
    return resolveImageUrl(agent.profile_photo || agent.image, 'assets/landingpage_images/defaultprofile.jfif');
  }
  isLoadingAgents = true;
  isLoadingProducts = true;

  // Profile completion
  profileAnalysis: ProfileAnalysis | null = null;
  showProfilePopup = false;

  // Services exposed for template
  protected toastService: ToastService;

  private readonly followService = inject(AgentFollowService);
  private readonly customerInvites = inject(CustomerInviteService);
  private readonly addressService = inject(AddressService);
  private readonly destroyRef = inject(DestroyRef);

  /** Agents' abroad addresses saved before countries existed; prompts them to finish setup. */
  addressesNeedingCountry = 0;

  private checkAgentAddressCountries(): void {
    if (!this.isLoggedIn || !this.isAgent) return;
    this.addressService.getAddresses().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => { this.addressesNeedingCountry = abroadAddressesMissingCountry(response.data || []).length; this.cdr.detectChanges(); },
      error: () => { /* the reminder is optional; Manage Agent Profile shows it too */ },
    });
  }
  followedAgents: Agent[] = [];
  followedLoading = false;
  followedLoadingMore = false;
  followedHasMore = false;
  followedError = '';
  private followedPage = 1;

  /**
   * Finishes invites opened before sign-in: a parcel an agent registered for this customer
   * (accepting it also follows the agent), then an agent profile invite, then loads the followed list.
   */
  private followPendingInviteThenLoad(): void {
    const parcelInvite = this.customerInvites.pending();
    if (!parcelInvite) { this.followPendingAgentThenLoad(); return; }
    this.customerInvites.clearPending();
    this.followedLoading = true;
    this.customerInvites.accept(parcelInvite.id, parcelInvite.token).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.toastService.success('The parcel your agent registered has been added to your account.');
        this.followPendingAgentThenLoad();
      },
      // Already added at sign-up, or the link was for another account: nothing more to do.
      error: () => this.followPendingAgentThenLoad(),
    });
  }

  private followPendingAgentThenLoad(): void {
    const invitedAgent = this.followService.takePendingInvite();
    if (!invitedAgent) { this.loadFollowedAgents(); return; }
    this.followedLoading = true;
    this.followService.follow(invitedAgent).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.loadFollowedAgents(),
      error: () => this.loadFollowedAgents(),
    });
  }

  loadFollowedAgents(loadMore = false): void {
    if (!this.authService.isAuthenticated() || (loadMore && (this.followedLoadingMore || !this.followedHasMore))) return;
    this.followedLoading = !loadMore; this.followedLoadingMore = loadMore; this.followedError = '';
    const page = loadMore ? this.followedPage + 1 : 1;
    this.followService.list(page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        this.followedAgents = loadMore ? [...this.followedAgents, ...response.data.agents] : response.data.agents;
        this.followedPage = page; this.followedHasMore = response.data.pagination.has_more;
        this.followedLoading = false; this.followedLoadingMore = false; this.categorizeAgents(); this.cdr.detectChanges();
      },
      error: () => { this.followedError = 'Unable to load followed agents.'; this.followedLoading = false; this.followedLoadingMore = false; this.cdr.detectChanges(); },
    });
  }

  // All agents from API
  allAgents: Agent[] = [];

  // Categorized agents
  nearbyAgents: Agent[] = [];
  topRatedAgents: Agent[] = [];
  expressAgents: Agent[] = [];
  bestValueAgents: Agent[] = [];
  newAgents: Agent[] = [];
  verifiedAgents: Agent[] = [];

  // Shipments and Products
  recentProducts: any[] = [];

  // Agents pagination
  agentsPage = 1;
  agentsPerPage = 10;
  agentsHasMore = false;
  isLoadingMoreAgents = false;

  // Products pagination
  productsPage = 1;
  productsPerPage = 10;
  productsHasMore = false;
  isLoadingMoreProducts = false;

  // Track displayed agents to prevent repetition
  private displayedAgentIds: Set<number> = new Set();

  constructor(
    protected router: Router,
    private agentService: AgentService,
    private authService: AuthService,
    private qrCodeService: QrCodeService,
    private profileCompletionService: ProfileCompletionService,
    toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) {
    this.toastService = toastService;
  }

  ngOnInit(): void {
    this.loadCurrentUser();
    this.checkProfileCompletion();
    this.isLoggedIn = this.authService.isAuthenticated();
    if (this.isLoggedIn) {
      // Signed-in users only see the agents they follow (most arrive via an
      // agent's invite link), so the marketplace-wide agent lists are never fetched.
      this.isLoadingAgents = false;
      this.followPendingInviteThenLoad();
      this.checkAgentAddressCountries();
    } else {
      this.loadAgents();
    }
    this.loadProducts();
  }

  loadCurrentUser(): void {
    this.currentUser = this.authService.getUser();
  }

  /**
   * Check if the user's BASIC profile is complete and show popup if needed.
   * Only checks essential fields (name, phone, location) — agent-specific
   * fields (pricing, bio, etc.) are not required for the popup.
   */
  checkProfileCompletion(): void {
    const user = this.authService.getUser();
    if (!user) return;

    const basicFields = ['firstname', 'lastname', 'phone', 'region', 'district'];
    const missingBasic = basicFields.filter(field => {
      const value = (user as any)[field];
      return !value || value === '' || value === null;
    });

    if (missingBasic.length > 0) {
      // Build a simple analysis for the popup
      this.profileAnalysis = {
        isComplete: false,
        missingFields: missingBasic.map(field => ({
          field,
          label: field.charAt(0).toUpperCase() + field.slice(1),
          description: '',
          importance: 'critical' as const,
          whyItMatters: ''
        })),
        completionPercentage: Math.round(((5 - missingBasic.length) / 5) * 100),
        role: this.profileCompletionService.getRole(user),
        nextRecommendedField: missingBasic[0]
      };

      setTimeout(() => {
        this.showProfilePopup = true;
        this.cdr.detectChanges();
      }, 800);
    }
  }

  onProfilePopupClose(): void {
    this.showProfilePopup = false;
  }

  onProfileComplete(): void {
    this.showProfilePopup = false;
  }

  loadAgents(): void {
    this.isLoadingAgents = true;
    this.agentService.getAvailableAgents(this.agentsPage, this.agentsPerPage).subscribe({
      next: (response) => {
        if (this.agentsPage === 1) {
          this.allAgents = response.agents;
        } else {
          this.allAgents = [...this.allAgents, ...response.agents];
        }
        this.agentsHasMore = response.pagination?.has_more ?? false;
        this.categorizeAgents();
        this.isLoadingAgents = false;
        this.isLoadingMoreAgents = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.toastService.error('Failed to load agents. Please try again.');
        this.isLoadingAgents = false;
        this.isLoadingMoreAgents = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadMoreAgents(): void {
    if (!this.agentsHasMore || this.isLoadingMoreAgents) return;
    this.isLoadingMoreAgents = true;
    this.agentsPage++;
    this.loadAgents();
  }

  categorizeAgents(): void {
    const userRegion = this.currentUser?.region;
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Reset displayed agents tracking
    this.displayedAgentIds.clear();
    this.followedAgents.forEach(agent => this.displayedAgentIds.add(agent.id));

    // Helper function to get agents not yet displayed
    const getUndisplayedAgents = (filterFn: (agent: Agent) => boolean, limit: number): Agent[] => {
      const filtered = this.allAgents
        .filter(agent => !this.displayedAgentIds.has(agent.id))
        .filter(filterFn)
        .slice(0, limit);
      
      // Mark these agents as displayed
      filtered.forEach(agent => this.displayedAgentIds.add(agent.id));
      return filtered;
    };

    // Priority 1: Nearby - Same region as user (highest priority)
    this.nearbyAgents = getUndisplayedAgents(
      agent => agent.region === userRegion,
      10
    );

    // Priority 2: Top Rated - Rating >= 4.5 with at least 5 reviews
    this.topRatedAgents = getUndisplayedAgents(
      agent => (agent.rating || 0) >= 4.5 && (agent.total_reviews || 0) >= 5,
      10
    ).sort((a, b) => (b.rating || 0) - (a.rating || 0));

    // Priority 3: Express - Specialization includes 'express'
    this.expressAgents = getUndisplayedAgents(
      agent => agent.specializations?.includes('express') || false,
      10
    ).sort((a, b) => (b.rating || 0) - (a.rating || 0));

    // Priority 4: Verified - is_verified = true
    this.verifiedAgents = getUndisplayedAgents(
      agent => agent.is_verified,
      10
    ).sort((a, b) => (b.rating || 0) - (a.rating || 0));

    // Priority 5: Best Value - Lowest base price (bottom 30%)
    const remainingForValue = this.allAgents.filter(agent => !this.displayedAgentIds.has(agent.id));
    const sortedByPrice = remainingForValue.sort((a, b) => (a.base_price || 999) - (b.base_price || 999));
    const thresholdIndex = Math.ceil(sortedByPrice.length * 0.3);
    this.bestValueAgents = sortedByPrice
      .slice(0, thresholdIndex > 0 ? thresholdIndex : 4)
      .slice(0, 10);
    this.bestValueAgents.forEach(agent => this.displayedAgentIds.add(agent.id));

    // Priority 6: New - Created within last 30 days (lowest priority)
    this.newAgents = getUndisplayedAgents(
      agent => {
        if (!agent.created_at) return false;
        const createdDate = new Date(agent.created_at);
        return createdDate > thirtyDaysAgo;
      },
      10
    ).sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  }

  goTo(route: string): void {
    this.router.navigate([route]);
  }

  getWelcomeMessage(): string {
    if (!this.currentUser) {
      return 'Welcome! Ready to ship with confidence?';
    }

    const role = this.currentUser.role;
    const name = this.currentUser.firstname;

    if (role === 'Seller' || role === 'seller' || role === 'agent') {
      return `Welcome back, ${name}! Ready to manage your deliveries and connect with customers?`;
    } else {
      return `Are you ready to ship today, ${name}? Find the best agents for your packages!`;
    }
  }

  viewAgentProfile(agentId: number): void {
    this.router.navigate(['/agent', agentId]);
  }

  viewShipmentDetails(shipmentId: string): void {
    this.router.navigate(['/account/shipping'], { queryParams: { highlight: shipmentId } });
  }

  viewProductDetails(productUuid: string): void {
    this.router.navigate(['/account/my-products'], { queryParams: { highlight: productUuid } });
  }

  getStatusClass(status: string): string {
    return getStatusBadgeClass(status);
  }

  getStatusLabel(status: string, transportMethod?: string | null): string {
    return getShipmentStageLabel(status, transportMethod);
  }

  getProgressBarColor(status: string): string {
    return getShipmentProgressColor(status);
  }

  getProgressStagesForShipment(status: string, transportMethod?: string | null): ProgressStage[] {
    return getProgressStages(status, undefined, transportMethod);
  }

  trackByAgentId(index: number, agent: Agent): number {
    return agent.id;
  }

  loadProducts(): void {
    this.isLoadingProducts = true;
    this.qrCodeService.getAll(this.productsPage, this.productsPerPage).subscribe({
      next: (res: any) => {
        // Handle both old flat format and new paginated format
        const qrCodes = res?.data?.qr_codes ?? res?.data ?? [];
        const newProducts = Array.isArray(qrCodes) ? qrCodes : [];
        if (this.productsPage === 1) {
          this.recentProducts = newProducts;
        } else {
          this.recentProducts = [...this.recentProducts, ...newProducts];
        }
        this.productsHasMore = res?.data?.pagination?.has_more ?? false;
        this.isLoadingProducts = false;
        this.isLoadingMoreProducts = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.isLoadingProducts = false;
        this.isLoadingMoreProducts = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadMoreProducts(): void {
    if (!this.productsHasMore || this.isLoadingMoreProducts) return;
    this.isLoadingMoreProducts = true;
    this.productsPage++;
    this.loadProducts();
  }

  get isAgent(): boolean {
    const role = this.currentUser?.role?.toLowerCase();
    return role === 'agent' || role === 'seller';
  }

  get activities(): { icon: string; label: string; route: string }[] {
    // No "Search Agent" shortcut: signed-in users only see the agents they follow.
    const base = [
      // Agents generate codes for their customers rather than booking with an agent themselves.
      { icon: 'fa-solid fa-qrcode', label: this.isAgent ? 'Generate QR for Customer' : 'Generate QRcode', route: '/qr-generator' },
      { icon: 'fa-solid fa-location-crosshairs', label: 'Track Shipping', route: '/account/shipping' }
    ];
    if (this.isAgent) {
      base.push({ icon: 'fa-solid fa-camera', label: 'Scan QR', route: '/scan-qr' });
    }
    return base;
  }

  // Helper methods for template
  getShipmentProgress(shipment: Shipment): number {
    return getShipmentProgress(shipment.status);
  }

  getShipmentLocation(shipment: Shipment): { from: string; to: string } {
    return {
      from: shipment.pickup_address?.split(',')[0] || 'Unknown',
      to: shipment.destination_address?.split(',')[0] || 'Unknown'
    };
  }

  getAgentName(shipment: Shipment): string {
    if (shipment.agent) {
      return `${shipment.agent.firstname} ${shipment.agent.lastname}`;
    }
    return 'Unassigned';
  }

  getShipmentCustomerName(shipment: Shipment): string {
    if (shipment.user) {
      return `${shipment.user.firstname} ${shipment.user.lastname}`;
    }
    return 'Unknown';
  }

  getEstimatedDelivery(shipment: Shipment): string {
    return localizeShipmentLabel(formatShipmentStatus(shipment.status), shipment.transport_method);
  }

  /**
   * Capitalize each word in a string (e.g. 'hello world' → 'Hello World')
   */
  capitalize(value: string | null | undefined): string {
    if (!value) return '';
    return value
      .toString()
      .toLowerCase()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }
}
