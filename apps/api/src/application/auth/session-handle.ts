/** The session of the current request, as the use cases need it. */
export interface SessionHandle {
  /** Issues a new session identifier and binds it to the user. */
  establish(userId: string): Promise<void>;
  destroy(): Promise<void>;
}
