import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { AppText, SecondaryButton } from "./ui";
import { blockedUserIds } from "@/lib/safety";
import { getSafetyStatus, subscribeSafetyStatus } from "@/lib/safety-state";
import { useAppTheme } from "@/theme";
import { foregroundRefresh } from "@/lib/foreground-refresh";

export function SafetyStatus({ always = false, onRecovered }: { always?: boolean; onRecovered?: () => void }) {
  const status = useSyncExternalStore(subscribeSafetyStatus, getSafetyStatus, getSafetyStatus);
  const [retrying, setRetrying] = useState(false);
  const c = useAppTheme().colors;
  const recovered = useRef(onRecovered); recovered.current = onRecovered;
  const needsRecovery = useRef(false);
  useEffect(() => { if (always) void blockedUserIds().catch(() => undefined); }, [always]);
  useEffect(() => {
    if (status.phase === "error") needsRecovery.current = true;
    if (status.phase === "ready" && needsRecovery.current) { needsRecovery.current = false; recovered.current?.(); }
  }, [status.phase]);
  useEffect(() => {
    const refresh = foregroundRefresh(() => {
      if (getSafetyStatus().phase === "error") return blockedUserIds().catch(() => undefined);
    }, 30000);
    return refresh.stop;
  }, []);
  const retry = async () => {
    setRetrying(true);
    try { await blockedUserIds(true); } catch { /* Keep recovery local to the affected screen. */ }
    finally { setRetrying(false); }
  };
  // Social screens already have a local empty/error state. Don't add a second
  // technical banner because an unrelated background badge check failed.
  if (!always) return status.phase === "error" ? <SecondaryButton height={40} fontSize={12} disabled={retrying} onPress={retry}>Reconnect social features</SecondaryButton> : null;
  return <View style={{ padding: 12, gap: 8 }} accessibilityLiveRegion="polite">
    {always ? <AppText size={13} weight="bold">Contact protection</AppText> : null}
    <AppText size={12} color={status.phase === "error" ? c.danger : c.muted}>{status.phase === "error" ? status.message : status.phase === "ready" ? "Blocked-contact checks are working." : status.phase === "checking" ? "Checking blocked contacts…" : "Check contact protection."}</AppText>
    {status.phase === "error" ? <AppText size={11} muted>Contact actions stay unavailable until this check succeeds. Your private tracking data is unaffected.</AppText> : null}
    {status.phase !== "ready" ? <SecondaryButton height={40} fontSize={12} disabled={retrying || status.phase === "checking"} onPress={retry}>{retrying ? "Checking…" : "Retry safety check"}</SecondaryButton> : null}
  </View>;
}
