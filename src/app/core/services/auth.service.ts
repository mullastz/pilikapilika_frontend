import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Observable, tap, map } from 'rxjs';
import { ApiService } from './api.service';
import {
  SignupRequest,
  SignupResponse,
  LoginRequest,
  LoginResponse,
  GoogleLoginRequest,
  GoogleLoginResponse,
  SignInResponse,
  User
} from '../interfaces/auth.interface';

/**
 * AuthService - Handles authentication operations only
 * (Login, Logout, Register, Token management)
 */
@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  constructor(private api: ApiService) {}

  /**
   * Register a new user
   */
  signup(data: SignupRequest): Observable<SignupResponse> {
    return this.api.post<SignupResponse>('register', data).pipe(
      tap(response => {
        // Don't save token on registration - user needs to verify email first
        if (response.data?.user) {
          // Store minimal user info for verification purposes
          localStorage.setItem('pending_verification_email', response.data.user.email);
        }
      })
    );
  }

  /**
   * Login user
   */
  login(credentials: LoginRequest): Observable<SignInResponse> {
    return this.api.post<SignInResponse>('login', credentials).pipe(
      tap(response => {
        // With two-factor authentication on, nothing is stored until the code is accepted.
        if ('token' in response) this.storeSession(response);
      })
    );
  }

  // ========== Two-factor sign-in step ==========

  /** Kept in memory only: a reload means signing in again, like the Google role step. */
  private twoFactorChallenge: string | null = null;

  /** Password or Google accepted; the authenticator-app code is still needed. */
  startTwoFactorChallenge(challenge: string): void {
    this.twoFactorChallenge = challenge;
  }

  hasTwoFactorChallenge(): boolean {
    return this.twoFactorChallenge !== null;
  }

  clearTwoFactorChallenge(): void {
    this.twoFactorChallenge = null;
  }

  /** Second sign-in step: a 6-digit app code, or a recovery code. */
  completeTwoFactorLogin(proof: { code?: string; recovery_code?: string }): Observable<LoginResponse> {
    return this.api.post<LoginResponse>('login/two-factor', { challenge: this.twoFactorChallenge, ...proof }).pipe(
      tap(response => {
        this.twoFactorChallenge = null;
        this.storeSession(response);
      })
    );
  }

  /**
   * Sign in / sign up with a Google ID token. A brand-new Google user without
   * a role gets `requires_role: true` back and nothing is stored.
   */
  googleLogin(idToken: string, role?: 'Buyer' | 'Seller'): Observable<GoogleLoginResponse> {
    const body: GoogleLoginRequest = role ? { id_token: idToken, role } : { id_token: idToken };
    return this.api.post<GoogleLoginResponse>('auth/google', body).pipe(
      tap(response => {
        if ('token' in response) {
          this.storeSession(response);
        }
      })
    );
  }

  /** Where to send a user right after a successful login (any method). */
  postLoginUrl(user: User | null | undefined): string {
    if (user?.is_agency_staff) {
      this.takeReturnUrl();
      return '/staff/tasks';
    }
    if (user?.is_admin) {
      return '/admin/dashboard';
    }
    return this.takeReturnUrl() || '/home';
  }

  private storeSession(response: LoginResponse): void {
    if (response.token) {
      this.saveToken(response.token);
    }
    if (response.data) {
      this.saveUser(response.data);
    }
    // Store profile completion status
    if (response.profile) {
      localStorage.setItem('profile_completion', JSON.stringify(response.profile));
    }
  }

  /**
   * Logout user
   */
  logout(): void {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user');
    localStorage.removeItem('profile_completion');
  }

  rememberReturnUrl(url: string | null): void {
    if (this.isBrowser && url && url.startsWith('/') && !url.startsWith('//') && !url.includes('\\')) {
      sessionStorage.setItem('auth_return_url', url);
    }
  }

  takeReturnUrl(): string | null {
    if (!this.isBrowser) return null;
    const url = sessionStorage.getItem('auth_return_url');
    sessionStorage.removeItem('auth_return_url');
    return url && url.startsWith('/') && !url.startsWith('//') && !url.includes('\\') ? url : null;
  }

  // ========== Token & User Storage ==========

  saveToken(token: string): void {
    localStorage.setItem('auth_token', token);
  }

  getToken(): string | null {
    if (!this.isBrowser) return null;
    return localStorage.getItem('auth_token');
  }

  saveUser(user: User): void {
    localStorage.setItem('user', JSON.stringify(user));
  }

  getUser(): User | null {
    if (!this.isBrowser) return null;
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
  }

  isAuthenticated(): boolean {
    return !!this.getToken();
  }

  // ========== Profile Completion Helpers ==========

  getProfileCompletionStatus(): { is_complete: boolean; missing_fields: string[] } | null {
    const status = localStorage.getItem('profile_completion');
    return status ? JSON.parse(status) : null;
  }

  setProfileComplete(): void {
    localStorage.setItem('profile_completion', JSON.stringify({ is_complete: true, missing_fields: [] }));
  }

  needsProfileCompletion(): boolean {
    const status = this.getProfileCompletionStatus();
    return status ? !status.is_complete : false;
  }

  // ========== Pending Verification Helpers ==========

  getPendingVerificationEmail(): string | null {
    return localStorage.getItem('pending_verification_email');
  }

  clearPendingVerification(): void {
    localStorage.removeItem('pending_verification_email');
  }

  // ========== Password Reset ==========

  /**
   * Request password reset email
   */
  forgotPassword(email: string): Observable<any> {
    return this.api.post('forgot-password', { email });
  }

  /**
   * Verify reset token is valid
   */
  verifyResetToken(uuid: string, token: string): Observable<any> {
    return this.api.get(`reset-password/${uuid}/verify?token=${token}`);
  }

  /**
   * Reset password with token
   */
  resetPassword(data: { uuid: string; token: string; password: string; password_confirmation: string }): Observable<any> {
    return this.api.post('reset-password', data);
  }
}
