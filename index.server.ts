import type { PluginServerContext } from "@getpaseo/plugin/server";
import { ShareServer } from "./server/share-server";
import { shareVideo } from "./shared/share";

export default function contribute(server: PluginServerContext) {
  const share = new ShareServer();
  server.handle(shareVideo, ({ path }) => share.share(path));
  return () => share.close();
}
