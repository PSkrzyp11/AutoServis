import { requiredEnvironment } from "./environment";

export type Account = {
  email: string;
  password: string;
};

const demoPassword = (): string => requiredEnvironment("DEMO_USER_PASSWORD");

export const WORKSHOP_NAME = "Auto Serwis Mokotów";

export function manager(): Account {
  return { email: "tomasz.wisniewski@example.com", password: demoPassword() };
}

export function mechanic(): Account {
  return { email: "marek.kaminski@example.com", password: demoPassword() };
}

export function estimateClient(): Account {
  return { email: "agnieszka.krawczyk@example.com", password: demoPassword() };
}

export function serviceBookClient(): Account {
  return { email: "magdalena.jankowska@example.com", password: demoPassword() };
}
