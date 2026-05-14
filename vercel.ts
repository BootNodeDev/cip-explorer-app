import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "vite",
  crons: [
    {
      path: "/api/cron/canton-index",
      schedule: "0 5 * * *",
    },
  ],
};
