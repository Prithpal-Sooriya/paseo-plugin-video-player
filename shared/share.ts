import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** Serves one video file on the local network at an unguessable link, for clients that cannot play it inline. */
export const shareVideo = defineRpc({
  name: "video.share",
  input: z.object({ path: z.string().min(1) }),
  output: z.object({
    urls: z.array(z.object({ url: z.string(), label: z.string() })),
    expiresAt: z.string(),
  }),
});
