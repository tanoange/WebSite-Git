// R8: classifica l'esito del reset demo per mostrare un messaggio vero.
// Il fallback locale resta disponibile, ma il messaggio dice sempre che la lavagna condivisa non e' stata resettata.

export type ResetDemoOutcomeInput =
  | { kind: "server" }
  | { kind: "http"; status: number; serverError?: string }
  | { kind: "network" };

export type ResetDemoOutcome = {
  kind: ResetDemoOutcomeInput["kind"];
  fallback: boolean;
  message: string;
};

export const RESET_DEMO_SERVER_MESSAGE =
  "Demo resettata sul server: 3 comande di oggi e 1 prenotata. ✨";

const LOCAL_ONLY_SUFFIX =
  "la demo è ripartita solo in questo browser, la lavagna condivisa non è stata resettata.";

const NETWORK_MESSAGE = `Server non raggiungibile: ${LOCAL_ONLY_SUFFIX}`;

export function describeResetDemoOutcome(input: ResetDemoOutcomeInput): ResetDemoOutcome {
  if (input.kind === "server") {
    return { kind: "server", fallback: false, message: RESET_DEMO_SERVER_MESSAGE };
  }
  if (input.kind === "network") {
    return { kind: "network", fallback: true, message: NETWORK_MESSAGE };
  }
  const { status } = input;
  const serverError = input.serverError?.trim().slice(0, 120);
  const detail = serverError ? `(HTTP ${status}: ${serverError})` : `(HTTP ${status})`;
  if (status === 401 || status === 403) {
    return {
      kind: "http",
      fallback: true,
      message: `Reset demo non consentito dal server ${detail}: ${LOCAL_ONLY_SUFFIX}`,
    };
  }
  if (status === 429) {
    return {
      kind: "http",
      fallback: true,
      message: `Troppi reset sul server ${detail}: ${LOCAL_ONLY_SUFFIX}`,
    };
  }
  if (status === 200) {
    return {
      kind: "http",
      fallback: true,
      message: `Risposta inattesa dal server ${detail}: ${LOCAL_ONLY_SUFFIX}`,
    };
  }
  return {
    kind: "http",
    fallback: true,
    message: `Il server non ha resettato la demo ${detail}: ${LOCAL_ONLY_SUFFIX}`,
  };
}
