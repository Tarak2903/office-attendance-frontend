import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from './config.service';

export type AttendanceStatus = 'NOT_SIGNED_IN' | 'SIGNED_IN' | 'SIGNED_OUT';

export interface AttendanceRecord {
  userId?: string;
  workDate: string;
  username?: string | null;
  signInAt?: string | null;
  signOutAt?: string | null;
  workedMinutes?: number | null;
  tz?: string;
  status: AttendanceStatus;
}

export interface HistoryResponse {
  from: string;
  to: string;
  items: AttendanceRecord[];
}

export interface AdminReport {
  date: string;
  present: number;
  signedOut: number;
  items: AttendanceRecord[];
}

export interface ManagedUser {
  username: string;
  email: string | null;
  status: string; // Cognito UserStatus: FORCE_CHANGE_PASSWORD (invited), CONFIRMED (active), ...
  enabled: boolean;
  isAdmin: boolean;
  createdAt: string | null;
}

export interface NewUser {
  username: string;
  email: string;
  isAdmin: boolean;
}

export interface MfaReset {
  username: string;
  temporaryPassword: string;
}

/** Pulls the `{error:{message}}` envelope out of an API error, with a fallback. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    const msg = (err.error as { error?: { message?: string } } | null)?.error?.message;
    if (msg) return msg;
    if (err.status === 0) return 'Network problem. Check your connection and try again.';
  }
  return 'Something went wrong. Please try again.';
}

@Injectable({ providedIn: 'root' })
export class AttendanceApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ConfigService);
  private get base(): string {
    return this.config.config.apiUrl.replace(/\/+$/, '');
  }

  today(): Promise<AttendanceRecord> {
    return firstValueFrom(this.http.get<AttendanceRecord>(`${this.base}/attendance/today`));
  }

  signIn(): Promise<AttendanceRecord> {
    return firstValueFrom(this.http.post<AttendanceRecord>(`${this.base}/attendance/sign-in`, {}));
  }

  signOut(): Promise<AttendanceRecord> {
    return firstValueFrom(this.http.post<AttendanceRecord>(`${this.base}/attendance/sign-out`, {}));
  }

  history(from: string, to: string): Promise<HistoryResponse> {
    const params = new HttpParams().set('from', from).set('to', to);
    return firstValueFrom(
      this.http.get<HistoryResponse>(`${this.base}/attendance/history`, { params }),
    );
  }

  adminReport(date: string): Promise<AdminReport> {
    const params = new HttpParams().set('date', date);
    return firstValueFrom(this.http.get<AdminReport>(`${this.base}/admin/attendance`, { params }));
  }

  listUsers(): Promise<{ items: ManagedUser[] }> {
    return firstValueFrom(this.http.get<{ items: ManagedUser[] }>(`${this.base}/admin/users`));
  }

  createUser(user: NewUser): Promise<ManagedUser> {
    return firstValueFrom(this.http.post<ManagedUser>(`${this.base}/admin/users`, user));
  }

  resendInvite(username: string): Promise<{ username: string; resent: boolean }> {
    return firstValueFrom(
      this.http.post<{ username: string; resent: boolean }>(`${this.base}/admin/users/resend-invite`, {
        username,
      }),
    );
  }

  resetMfa(username: string): Promise<MfaReset> {
    return firstValueFrom(
      this.http.post<MfaReset>(`${this.base}/admin/users/reset-mfa`, { username }),
    );
  }
}
