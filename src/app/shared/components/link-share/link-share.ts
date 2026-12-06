import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, inject, input, signal } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Shares a link the same way as the agent profile Share button: the device share sheet when
 * available, otherwise copy to the clipboard, otherwise show the link to copy by hand.
 */
@Component({
  selector: 'app-link-share',
  host: { class: 'block min-w-0' },
  template: `
    <button type="button" (click)="share()" [disabled]="!url() || busy()"
            class="w-full min-h-10 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-orange-500 text-white hover:bg-orange-600 transition disabled:opacity-50">
      <i class="fa-solid fa-share-nodes" aria-hidden="true"></i> {{ label() }}
    </button>
    @if (showLink()) {
      <label class="mt-3 block text-xs text-gray-500 dark:text-gray-400">{{ linkLabel() }}
        <input type="text" readonly [value]="url()" (focus)="$any($event.target).select()"
               class="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#222] px-3 py-2 text-sm text-gray-800 dark:text-gray-100" />
      </label>
    }
  `,
})
export class LinkShare {
  readonly url = input('');
  readonly title = input('Pilikapilika');
  readonly text = input('');
  readonly label = input('Share');
  readonly linkLabel = input('Link');
  readonly busy = signal(false);
  readonly showLink = signal(false);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly toast = inject(ToastService);

  async share(): Promise<void> {
    if (!this.browser || !this.url() || this.busy()) return;
    this.busy.set(true);
    try {
      if (navigator.share) {
        await navigator.share({ title: this.title(), text: this.text() || undefined, url: this.url() });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(this.url());
        this.toast.success('Link copied.');
      } else {
        this.showLink.set(true);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) this.showLink.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
