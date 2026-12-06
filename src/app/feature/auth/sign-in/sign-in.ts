import { Component, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HttpErrorResponse } from '@angular/common/http';
import { GoogleSignInButton } from '../../../shared/components/google-sign-in-button/google-sign-in-button';

@Component({
  selector: 'app-sign-in',
  imports: [ CommonModule, ReactiveFormsModule, RouterLink, GoogleSignInButton ],
  templateUrl: './sign-in.html',
  styleUrl: './sign-in.css',
})
export class SignIn {
  signInForm: FormGroup;
  isLoading = signal(false);
  showPassword = signal(false);

  private readonly route = inject(ActivatedRoute);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private authService = inject(AuthService);
  private toastService = inject(ToastService);

  constructor() {
    this.authService.rememberReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
    this.signInForm = this.fb.group({
      login: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]]
    });
  }

  get f() {
    return this.signInForm.controls;
  }

  togglePasswordVisibility() {
    this.showPassword.update(v => !v);
  }

  onSubmit() {
    if (this.signInForm.invalid) {
      this.signInForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);

    const loginData = {
      login: this.signInForm.value.login?.trim().toLowerCase(),
      password: this.signInForm.value.password
    };

    this.authService.login(loginData).subscribe({
      next: (response) => {
        this.isLoading.set(false);
        if ('two_factor_required' in response) {
          this.authService.startTwoFactorChallenge(response.challenge);
          this.router.navigate(['/two-factor']);
          return;
        }
        this.toastService.success('Welcome back! Login successful.');
        // Redirect admins to dashboard, others to home
        if (response.data?.is_agency_staff) {
          this.authService.takeReturnUrl();
          this.router.navigate(['/staff/tasks']);
        } else if (response.data?.is_admin) {
          this.router.navigate(['/admin/dashboard']);
        } else {
          this.router.navigateByUrl(this.authService.takeReturnUrl() || '/home');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        const errorMsg = this.extractErrorMessage(err);
        this.toastService.error(errorMsg);
      }
    });
  }

  goBack() {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      // No history (e.g. opened the page directly) — landing page redirects
      // logged-in users to /home automatically
      this.router.navigate(['/']);
    }
  }

  private extractErrorMessage(err: HttpErrorResponse): string {
    // Laravel validation errors (422 status with errors object)
    if (err.error?.errors) {
      // Get first error from any field (login, email, etc.)
      const errorKeys = Object.keys(err.error.errors);
      for (const key of errorKeys) {
        const messages = err.error.errors[key];
        if (Array.isArray(messages) && messages.length > 0) {
          return messages[0];
        }
      }
    }

    // Laravel message field (generic message)
    if (err.error?.message && err.error.message !== 'The given data was invalid.') {
      return err.error.message;
    }

    // Check for specific error indicators in the error object
    const errorStr = JSON.stringify(err.error).toLowerCase();
    if (errorStr.includes('not approved') || errorStr.includes('not yet approved')) {
      return 'Your account is not yet approved. Please contact System Administrator.';
    }
    if (errorStr.includes('password is incorrect')) {
      return 'The provided password is incorrect.';
    }
    if (errorStr.includes('credentials do not match')) {
      return 'The provided credentials do not match our records.';
    }

    // HTTP status based fallbacks
    if (err.status === 422) {
      return 'Invalid login credentials. Please check your email and password.';
    }

    if (err.status === 401) {
      return 'Invalid credentials. Please check your email and password.';
    }

    if (err.status === 403) {
      return 'Your account is not approved yet. Please contact the administrator.';
    }

    if (err.status === 0) {
      return 'Cannot connect to server. Please check your internet connection.';
    }

    return 'Login failed. Please try again later.';
  }
}
