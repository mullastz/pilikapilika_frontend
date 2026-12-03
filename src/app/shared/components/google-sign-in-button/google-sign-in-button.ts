import { AfterViewInit, Component, ElementRef, inject, input, viewChild } from '@angular/core';
import { GoogleButtonText, GoogleIdentityService } from '../../../core/services/google-identity.service';

/**
 * Renders Google's official "Sign in with Google" button, followed by an "or use email" divider.
 * Renders nothing when no Google Client ID is configured.
 */
@Component({
  selector: 'app-google-sign-in-button',
  template: `
    @if (google.enabled) {
      <div class="relative flex justify-center min-h-11" [class.opacity-60]="google.busy()" [attr.aria-busy]="google.busy()">
        <div #button class="w-full max-w-100 flex justify-center"></div>
      </div>
      <div class="flex items-center gap-3 my-3 text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
        <span class="h-px flex-1 bg-gray-200 dark:bg-gray-700"></span>
        or use email
        <span class="h-px flex-1 bg-gray-200 dark:bg-gray-700"></span>
      </div>
    }
  `,
})
export class GoogleSignInButton implements AfterViewInit {
  readonly text = input<GoogleButtonText>('continue_with');
  protected readonly google = inject(GoogleIdentityService);
  private readonly button = viewChild<ElementRef<HTMLElement>>('button');

  ngAfterViewInit(): void {
    const el = this.button()?.nativeElement;
    if (el) {
      this.google.renderButton(el, this.text()).catch(() => {
        // Script blocked or offline: hide the divider + empty slot; email/password still works.
        el.closest('app-google-sign-in-button')?.setAttribute('hidden', '');
      });
    }
  }
}
