export interface LoginFailedEvent {
  username: string;
  clientAddress: string;
  at: Date;
}

export interface LoginBlockedEvent extends LoginFailedEvent {
  retryAfterSeconds: number;
}

/** Security log of authentication failures. Never receives passwords. */
export interface AuthEventLog {
  loginFailed(event: LoginFailedEvent): void;
  loginBlocked(event: LoginBlockedEvent): void;
}
