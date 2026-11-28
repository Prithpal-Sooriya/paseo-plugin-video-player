import {
  openExternalUrl,
  type PluginFilePanelProps,
  useFileUrl,
  useRpc,
  useTabState,
} from "@getpaseo/plugin/client";
import { useMutation } from "@tanstack/react-query";
import { DocumentFrame, Loading } from "@getpaseo/plugin/client/ui";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { shareVideo } from "../shared/share";
import { mountVideo, type VideoHandle } from "./web";

const positionSchema = z.object({ position: z.number().nonnegative() });
const defaultPosition = { position: 0 };
const SAVE_EVERY_SECONDS = 2;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

/** Web and desktop: an HTML5 video element with native controls. Remembers the position per tab. */
function WebVideo({ url, props }: { url: string; props: PluginFilePanelProps }) {
  const { theme, tab } = props;
  const parent = useRef<View>(null);
  const player = useRef<VideoHandle | null>(null);
  const [saved, setSaved] = useTabState(tab, positionSchema, defaultPosition);
  const lastSaved = useRef(saved.position);
  const [error, setError] = useState<string | null>(null);
  const initialUrl = useRef(url);
  const initialPosition = useRef(saved.position);
  const setSavedRef = useRef(setSaved);
  setSavedRef.current = setSaved;

  useLayoutEffect(() => {
    const handle = mountVideo(
      parent.current,
      initialUrl.current,
      initialPosition.current,
      theme.colors.surface0,
      {
        onTimeUpdate(seconds) {
          if (Math.abs(seconds - lastSaved.current) < SAVE_EVERY_SECONDS) return;
          lastSaved.current = seconds;
          setSavedRef.current({ position: Math.floor(seconds) });
        },
        onError: setError,
      },
    );
    player.current = handle;
    return () => {
      handle?.destroy();
      player.current = null;
    };
    // Mount once; source and colour changes are applied without remounting.
  }, []);

  useEffect(() => {
    setError(null);
    player.current?.setSource(url);
  }, [url]);

  const styles = useMemo(
    () => ({
      panel: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
      stage: { flex: 1, minHeight: 0 },
      error: {
        color: theme.colors.statusDanger,
        paddingHorizontal: 16,
        paddingVertical: 8,
        backgroundColor: theme.colors.surface1,
      },
    }),
    [theme],
  );

  return (
    <View style={styles.panel}>
      {error ? (
        <Text style={styles.error} testID="video-player-error">
          {error}
        </Text>
      ) : null}
      <View ref={parent} style={styles.stage} testID="video-player" />
    </View>
  );
}

/**
 * Android: Paseo's document frame cannot show video there, so the daemon serves the file at a private
 * one-hour link on the local network and the phone's browser plays it.
 */
function AndroidVideo({ props }: { props: PluginFilePanelProps }) {
  const { file, theme } = props;
  const share = useRpc(shareVideo);
  const open = useMutation({
    mutationFn: async (index: number) => {
      const result = await share({ path: file.path });
      const choice = result.urls[Math.min(index, result.urls.length - 1)];
      await openExternalUrl(choice.url);
      return result;
    },
  });
  const styles = useMemo(
    () => ({
      center: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, padding: 24, gap: 12 },
      text: { color: theme.colors.foregroundMuted, textAlign: "center" as const },
      error: { color: theme.colors.statusDanger, textAlign: "center" as const },
      button: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: theme.colors.accent },
      secondary: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border },
      buttonText: { color: theme.colors.accentForeground, fontSize: 15 },
      secondaryText: { color: theme.colors.foreground, fontSize: 13 },
    }),
    [theme],
  );
  const others = open.data?.urls.slice(1) ?? [];
  return (
    <View style={styles.center} testID="video-player-android">
      <Text style={styles.text}>Android can't play video inside Paseo yet. Open it in your browser instead.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Play video in browser"
        disabled={open.isPending}
        onPress={() => open.mutate(0)}
        style={styles.button}
      >
        <Text style={styles.buttonText}>{open.isPending ? "Preparing…" : "Play in browser"}</Text>
      </Pressable>
      {open.isError ? <Text style={styles.error}>{open.error.message}</Text> : null}
      {open.isSuccess ? (
        <Text style={styles.text}>
          Your phone needs to be on the same network as {open.data.urls[0].label}. The link works for one hour.
        </Text>
      ) : null}
      {others.map((entry, index) => (
        <Pressable
          key={entry.url}
          accessibilityRole="button"
          onPress={() => open.mutate(index + 1)}
          style={styles.secondary}
        >
          <Text style={styles.secondaryText}>Try {entry.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function VideoPanel(props: PluginFilePanelProps) {
  const { file, theme, layout } = props;
  const url = useFileUrl(file);
  const styles = useMemo(
    () => ({
      panel: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
      header: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        paddingHorizontal: layout.compact ? 12 : 16,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      },
      name: { flex: 1, color: theme.colors.foreground, fontSize: 13 },
      meta: { color: theme.colors.foregroundMuted, fontSize: 12 },
      center: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, padding: 24 },
      error: { color: theme.colors.statusDanger, textAlign: "center" as const },
    }),
    [theme, layout.compact],
  );

  let body;
  if (url.status === "loading") body = <Loading />;
  else if (url.status === "error") {
    body = (
      <View style={styles.center}>
        <Text style={styles.error}>{url.error.message}</Text>
      </View>
    );
  } else if (layout.platform === "web") body = <WebVideo url={url.url} props={props} />;
  else if (layout.platform === "android") body = <AndroidVideo props={props} />;
  // iOS: the native WebView plays the local file with system controls.
  else body = <DocumentFrame url={url.url} testID="video-player-native" />;

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text style={styles.name} numberOfLines={1}>
          {file.name}
        </Text>
        <Text style={styles.meta}>{formatBytes(file.size)}</Text>
      </View>
      {body}
    </View>
  );
}
