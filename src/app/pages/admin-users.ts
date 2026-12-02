import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AttendanceApi, ManagedUser, MfaReset, apiErrorMessage } from '../core/attendance-api';
import { AuthService } from '../core/auth.service';

const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

export function statusLabel(user: Pick<ManagedUser, 'status' | 'enabled'>): string {
  if (!user.enabled) return 'Disabled';
  switch (user.status) {
    case 'FORCE_CHANGE_PASSWORD':
      return 'Invited';
    case 'CONFIRMED':
      return 'Active';
    default:
      return user.status;
  }
}

export function validateNewUser(username: string, email: string): string {
  if (!USERNAME_RE.test(username.trim())) {
    return 'User ID must be 2–64 characters: letters, numbers, dot, dash or underscore.';
  }
  if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address.';
  return '';
}

@Component({
  selector: 'app-admin-users',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page" aria-labelledby="users-title">
      <header class="page-head">
        <h1 id="users-title">Users</h1>
        <p class="muted">
          Invite employees and help people who lost their phone. New users get a temporary
          password by email and set up their authenticator app at first sign-in.
        </p>
      </header>

      <div class="card section" aria-labelledby="invite-title">
        <h2 id="invite-title">Invite someone</h2>
        <form (ngSubmit)="invite()" novalidate>
          <label for="new-username">User ID</label>
          <input id="new-username" name="username" [(ngModel)]="username" autocomplete="off"
                 autocapitalize="none" spellcheck="false" />
          <label for="new-email">Email</label>
          <input id="new-email" name="email" type="email" [(ngModel)]="email" autocomplete="off" />
          <label class="check">
            <input type="checkbox" name="isAdmin" [(ngModel)]="isAdmin" /> Make this person an admin
          </label>
          <button class="btn btn-primary" type="submit" [disabled]="inviting()">Send invite</button>
        </form>
        <div aria-live="polite">
          @if (inviteError()) { <p class="alert alert-error" role="alert">{{ inviteError() }}</p> }
          @if (inviteDone()) { <p class="alert alert-ok">{{ inviteDone() }}</p> }
        </div>
      </div>

      @if (reset(); as r) {
        <div class="card section" role="status" aria-labelledby="reset-title">
          <h2 id="reset-title">One-time password for {{ r.username }}</h2>
          <p class="secret" data-testid="temp-password">{{ r.temporaryPassword }}</p>
          <p class="muted">
            Shown only once. Give it to {{ r.username }} in person or by phone — not by email or
            chat. At sign-in they choose a new password and scan a new QR code.
          </p>
          <button class="btn btn-ghost" type="button" (click)="reset.set(null)">Done</button>
        </div>
      }

      <div aria-live="polite">
        @if (error()) { <p class="alert alert-error" role="alert">{{ error() }}</p> }
        @if (notice()) { <p class="alert alert-ok">{{ notice() }}</p> }
      </div>

      <div class="card table-wrap">
        <table>
          <caption class="sr-only">All users</caption>
          <thead>
            <tr>
              <th scope="col">User</th><th scope="col">Email</th><th scope="col">Role</th>
              <th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            @for (u of users(); track u.username) {
              <tr>
                <td>{{ u.username }}</td>
                <td>{{ u.email }}</td>
                <td>{{ u.isAdmin ? 'Admin' : 'Employee' }}</td>
                <td><span class="badge">{{ label(u) }}</span></td>
                <td class="actions">
                  @if (u.status === 'FORCE_CHANGE_PASSWORD') {
                    <button class="btn btn-ghost btn-sm" type="button" [disabled]="busy() === u.username"
                            (click)="resend(u)">Resend invite</button>
                  } @else if (u.username.toLowerCase() !== me()) {
                    <button class="btn btn-ghost btn-sm" type="button" [disabled]="busy() === u.username"
                            (click)="resetMfa(u)">Reset authenticator</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5" class="muted">{{ loading() ? 'Loading…' : 'No users yet.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class AdminUsers implements OnInit {
  private readonly api = inject(AttendanceApi);
  private readonly auth = inject(AuthService);

  protected username = '';
  protected email = '';
  protected isAdmin = false;

  protected readonly users = signal<ManagedUser[]>([]);
  protected readonly loading = signal(false);
  protected readonly inviting = signal(false);
  protected readonly busy = signal('');
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly inviteError = signal('');
  protected readonly inviteDone = signal('');
  protected readonly reset = signal<MfaReset | null>(null);

  protected readonly label = statusLabel;
  protected readonly me = () => (this.auth.user()?.username ?? '').toLowerCase();

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.users.set((await this.api.listUsers()).items);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected async invite(): Promise<void> {
    this.inviteError.set('');
    this.inviteDone.set('');
    const problem = validateNewUser(this.username, this.email);
    if (problem) {
      this.inviteError.set(problem);
      return;
    }
    this.inviting.set(true);
    try {
      const created = await this.api.createUser({
        username: this.username.trim(),
        email: this.email.trim(),
        isAdmin: this.isAdmin,
      });
      this.inviteDone.set(`Invite sent to ${created.email}. Check their spam folder if it does not arrive.`);
      this.username = '';
      this.email = '';
      this.isAdmin = false;
      await this.load();
    } catch (err) {
      this.inviteError.set(apiErrorMessage(err));
    } finally {
      this.inviting.set(false);
    }
  }

  protected async resend(user: ManagedUser): Promise<void> {
    await this.act(user.username, async () => {
      await this.api.resendInvite(user.username);
      this.notice.set(`Invite re-sent to ${user.email ?? user.username}.`);
    });
  }

  protected async resetMfa(user: ManagedUser): Promise<void> {
    const ok = window.confirm(
      `Reset the authenticator for ${user.username}? They will be signed out everywhere and need ` +
        'the one-time password you are about to see.',
    );
    if (!ok) return;
    await this.act(user.username, async () => {
      this.reset.set(await this.api.resetMfa(user.username));
    });
  }

  private async act(username: string, work: () => Promise<void>): Promise<void> {
    this.error.set('');
    this.notice.set('');
    this.busy.set(username);
    try {
      await work();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set('');
    }
  }
}
