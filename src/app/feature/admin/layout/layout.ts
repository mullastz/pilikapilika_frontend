import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

export interface NavItem {
  label: string;
  route: string;
  icon: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Sidebar sections, grouped by what the admin is working on. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', route: '/admin/dashboard', icon: 'fa-solid fa-chart-pie' },
    ],
  },
  {
    label: 'People',
    items: [
      { label: 'Users', route: '/admin/users', icon: 'fa-solid fa-users' },
      { label: 'Agents', route: '/admin/agents', icon: 'fa-solid fa-truck-fast' },
    ],
  },
  {
    label: 'Logistics',
    items: [
      { label: 'Shipments', route: '/admin/shipments', icon: 'fa-solid fa-box' },
      { label: 'Containers & Batches', route: '/admin/containers', icon: 'fa-solid fa-boxes-stacked' },
      { label: 'Packages', route: '/admin/packages', icon: 'fa-solid fa-cubes' },
      { label: 'QR Codes', route: '/admin/qr-codes', icon: 'fa-solid fa-qrcode' },
    ],
  },
  {
    label: 'Finance & Feedback',
    items: [
      { label: 'Payments', route: '/admin/payments', icon: 'fa-solid fa-credit-card' },
      { label: 'Reviews', route: '/admin/reviews', icon: 'fa-solid fa-star' },
    ],
  },
  {
    label: 'Platform',
    items: [
      { label: 'Regions', route: '/admin/regions', icon: 'fa-solid fa-map-location-dot' },
      { label: 'Settings', route: '/admin/settings', icon: 'fa-solid fa-gear' },
      { label: 'Activity Logs', route: '/admin/logs', icon: 'fa-solid fa-clock-rotate-left' },
    ],
  },
  {
    label: 'Account',
    items: [
      { label: 'My Account', route: '/admin/account', icon: 'fa-solid fa-user-shield' },
    ],
  },
];

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, RouterOutlet],
  templateUrl: './layout.html',
  styleUrl: './layout.css'
})
export class AdminLayout implements OnInit {
  navGroups = NAV_GROUPS;
  sidebarOpen = signal(false);
  mobileMenuOpen = signal(false);
  currentUser: ReturnType<AuthService['getUser']> | null = null;

  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.currentUser = this.authService.getUser();
    this.sidebarOpen.set(window.innerWidth >= 1024);
  }

  toggleSidebar(): void {
    this.sidebarOpen.update(v => !v);
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(v => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  isActive(route: string): boolean {
    return this.router.url === route || this.router.url.startsWith(route + '/');
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/sign-in']);
  }
}
