import { LoggerAuthEventLog } from "./logger-auth-event-log";

describe("LoggerAuthEventLog", () => {
  const at = new Date("2026-01-01T10:00:00.000Z");
  let lines: string[];
  let log: LoggerAuthEventLog;

  beforeEach(() => {
    lines = [];
    log = new LoggerAuthEventLog({ warn: (m: string) => lines.push(m) });
  });

  it("writes one line per failed login with the event type", () => {
    log.loginFailed({ username: "demo", clientAddress: "10.0.0.1", at });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("event=auth.login.failed");
    expect(lines[0]).toContain("2026-01-01T10:00:00.000Z");
  });

  it("writes one line per blocked attempt with the wait", () => {
    log.loginBlocked({
      username: "demo",
      clientAddress: "10.0.0.1",
      at,
      retryAfterSeconds: 600,
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("event=auth.login.blocked");
    expect(lines[0]).toContain("retryAfterSeconds=600");
  });

  it("keeps a username with line breaks on a single line", () => {
    log.loginFailed({
      username: "evil\nevent=auth.login.blocked\r\nx",
      clientAddress: "10.0.0.1",
      at,
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/[\r\n]/);
  });

  it("replaces U+2028, U+2029 and other control characters in the username", () => {
    log.loginFailed({
      username: "a\u2028b\u2029c\u0085d\u007fe",
      clientAddress: "10.0.0.1",
      at,
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/[\r\n\u2028\u2029\u0085\u007f]/);
    expect(lines[0]).toContain('username="a_b_c_d_e"');
  });

  it("cuts the username at 60 characters", () => {
    log.loginFailed({
      username: "u".repeat(100),
      clientAddress: "10.0.0.1",
      at,
    });

    expect(lines[0]).toContain(`"${"u".repeat(60)}"`);
    expect(lines[0]).not.toContain("u".repeat(61));
  });

  it("has no way to receive a password", () => {
    log.loginFailed({ username: "demo", clientAddress: "10.0.0.1", at });

    expect(lines.join("\n")).not.toMatch(/password/i);
  });
});
