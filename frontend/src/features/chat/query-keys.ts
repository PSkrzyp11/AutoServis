export type ChatTarget =
  { kind: "client"; orderId: string } | { kind: "staff"; workshopId: string; orderId: string };

export const chatKeys = {
  all: ["chat"] as const,
  thread: (target: ChatTarget) =>
    target.kind === "client"
      ? (["chat", "client", target.orderId] as const)
      : (["chat", "staff", target.workshopId, target.orderId] as const),
};
