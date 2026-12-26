import { describe, expect, it } from "vitest";
import {
  RESET_DEMO_SERVER_MESSAGE,
  describeResetDemoOutcome,
} from "@/lib/reset-demo";

const OLD_TOAST = "Demo ripartita da zero";

describe("R8 — messaggi del reset demo", () => {
  it("esito 200: reset server riuscito, nessun fallback", () => {
    const outcome = describeResetDemoOutcome({ kind: "server" });
    expect(outcome.kind).toBe("server");
    expect(outcome.fallback).toBe(false);
    expect(outcome.message).toBe(RESET_DEMO_SERVER_MESSAGE);
    expect(outcome.message).toContain("Demo resettata sul server");
    expect(outcome.message).not.toContain("solo in questo browser");
  });

  for (const status of [401, 403]) {
    it(`esito ${status}: fallback locale e messaggio di rifiuto esplicito`, () => {
      const outcome = describeResetDemoOutcome({
        kind: "http",
        status,
        serverError: "Credenziale reset demo non valida.",
      });
      expect(outcome.kind).toBe("http");
      expect(outcome.fallback).toBe(true);
      expect(outcome.message).toContain(`HTTP ${status}`);
      expect(outcome.message).toContain("Credenziale reset demo non valida.");
      expect(outcome.message).toContain("solo in questo browser");
      expect(outcome.message).toContain("la lavagna condivisa non è stata resettata");
      expect(outcome.message).not.toContain(OLD_TOAST);
      expect(outcome.message).not.toContain("Demo resettata sul server");
    });
  }

  it("esito 429: troppi reset, fallback locale e messaggio esplicito", () => {
    const outcome = describeResetDemoOutcome({ kind: "http", status: 429 });
    expect(outcome.fallback).toBe(true);
    expect(outcome.message).toContain("Troppi reset sul server");
    expect(outcome.message).toContain("HTTP 429");
    expect(outcome.message).toContain("solo in questo browser");
    expect(outcome.message).not.toContain(OLD_TOAST);
  });

  it("esito 409: conflitto, fallback locale e messaggio esplicito", () => {
    const outcome = describeResetDemoOutcome({
      kind: "http",
      status: 409,
      serverError: "Lavagna occupata da un'altra modifica. Riprova.",
    });
    expect(outcome.fallback).toBe(true);
    expect(outcome.message).toContain("HTTP 409");
    expect(outcome.message).toContain("Il server non ha resettato la demo");
    expect(outcome.message).toContain("solo in questo browser");
    expect(outcome.message).not.toContain(OLD_TOAST);
  });

  it("esito 500: errore server, fallback locale e messaggio esplicito", () => {
    const outcome = describeResetDemoOutcome({
      kind: "http",
      status: 500,
      serverError: "Impossibile resettare la demo.",
    });
    expect(outcome.fallback).toBe(true);
    expect(outcome.message).toContain("HTTP 500");
    expect(outcome.message).toContain("Impossibile resettare la demo.");
    expect(outcome.message).toContain("solo in questo browser");
    expect(outcome.message).not.toContain(OLD_TOAST);
  });

  it("errore di rete: server non raggiungibile e fallback locale", () => {
    const outcome = describeResetDemoOutcome({ kind: "network" });
    expect(outcome.kind).toBe("network");
    expect(outcome.fallback).toBe(true);
    expect(outcome.message).toContain("Server non raggiungibile");
    expect(outcome.message).toContain("solo in questo browser");
    expect(outcome.message).not.toContain(OLD_TOAST);
    expect(outcome.message).not.toContain("Demo resettata sul server");
  });

  it("200 con corpo non valido: risposta inattesa, mai spacciata per reset server", () => {
    const outcome = describeResetDemoOutcome({ kind: "http", status: 200 });
    expect(outcome.fallback).toBe(true);
    expect(outcome.message).toContain("Risposta inattesa dal server");
    expect(outcome.message).not.toBe(RESET_DEMO_SERVER_MESSAGE);
  });

  it("nessun messaggio di fallback usa il vecchio toast", () => {
    const messages = [
      describeResetDemoOutcome({ kind: "http", status: 401 }).message,
      describeResetDemoOutcome({ kind: "http", status: 403 }).message,
      describeResetDemoOutcome({ kind: "http", status: 429 }).message,
      describeResetDemoOutcome({ kind: "http", status: 409 }).message,
      describeResetDemoOutcome({ kind: "http", status: 500 }).message,
      describeResetDemoOutcome({ kind: "network" }).message,
    ];
    for (const message of messages) {
      expect(message).not.toContain(OLD_TOAST);
      expect(message).toContain("solo in questo browser");
    }
  });
});
