/** Dependency-injection tokens of the auth wiring (architecture §5.1). */
export const USER_REPOSITORY = Symbol("USER_REPOSITORY");
export const PASSWORD_HASHER = Symbol("PASSWORD_HASHER");
export const CLOCK = Symbol("CLOCK");
export const LOGIN_ATTEMPT_STORE = Symbol("LOGIN_ATTEMPT_STORE");
export const AUTH_EVENT_LOG = Symbol("AUTH_EVENT_LOG");
export const SESSION_STORE = Symbol("SESSION_STORE");
export const SESSION_CONFIG = Symbol("SESSION_CONFIG");
