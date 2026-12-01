import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText, Avatar, Card, Field, Input, PrimaryButton, SecondaryButton, SectionLabel } from "@/components/ui";
import { sendMatchMessage } from "@/lib/matches";
import type { UserProfile } from "@/lib/profile";
import {
  bookingLine, dateLabel, requestBooking, sessionLengths, sessionPrice, sessionTimes, sessionTypes, setBookingStatus,
  upcomingDates, type TrainerBooking,
} from "@/lib/trainer-bookings";
import { useAppTheme } from "@/theme";

export type MatchPerson = { userId: string; name: string; photo: string | null; gym: string; profile: UserProfile | null };

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? theme.colors.primaryTint : theme.colors.surfaceRaised, borderColor: selected ? theme.colors.primary : theme.colors.border }]}>
      <AppText size={13} weight="bold" color={selected ? theme.colors.accent : theme.colors.muted}>{label}</AppText>
    </Pressable>
  );
}

// Rate, specialties and bio for a trainer. Used on profile cards and in the booking sheet.
export function TrainerSummary({ profile }: { profile: UserProfile | null }) {
  const theme = useAppTheme();
  if (!profile?.isTrainer) return null;
  const trainer = profile.trainer;
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        <View style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
          <AppText size={11} weight="extrabold" color={theme.colors.primaryText}>PERSONAL TRAINER</AppText>
        </View>
        {trainer?.rate ? <AppText size={14} weight="bold">${trainer.rate}/hr</AppText> : null}
      </View>
      {trainer?.specialties.length ? <AppText size={13} muted>{trainer.specialties.join(" · ")}</AppText> : null}
      {trainer?.bio ? <AppText size={13}>{trainer.bio}</AppText> : null}
    </View>
  );
}

const statusLabel: Record<TrainerBooking["status"], string> = {
  requested: "REQUESTED", confirmed: "CONFIRMED", declined: "DECLINED", cancelled: "CANCELLED",
};

// Booking sheet inside a match's chat. If the other person is a trainer, you can request a
// session. Either way it lists the sessions between you two, with the actions your side can take.
export function TrainerBookingSheet({ me, matchId, other, bookings, visible, onClose, onChanged }: {
  me: string; matchId: string; other: MatchPerson; bookings: TrainerBooking[]; visible: boolean; onClose: () => void; onChanged: () => void;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const canBook = other.profile?.isTrainer === true;
  const dates = upcomingDates();
  const types = other.profile?.trainer?.specialties.length
    ? [...sessionTypes.slice(0, 3), ...other.profile.trainer.specialties.map(item => `${item} session`)]
    : [...sessionTypes];
  const [sessionType, setSessionType] = useState<string>(types[0]);
  const [date, setDate] = useState(dates[0]);
  const [time, setTime] = useState<string>(sessionTimes[1]);
  const [minutes, setMinutes] = useState<number>(60);
  const [location, setLocation] = useState(other.gym);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<TrainerBooking | null>(null);
  const price = sessionPrice(other.profile?.trainer?.rate, minutes);
  const firstName = other.name.split(" ")[0] || other.name;
  const shown = bookings.filter(item => item.status !== "cancelled" && item.status !== "declined");
  const past = bookings.filter(item => item.status === "cancelled" || item.status === "declined");

  async function book() {
    if (!location.trim()) { setError("Add where you'll meet."); return; }
    setBusy("book"); setError(null);
    try {
      const booking = await requestBooking(matchId, { sessionType, date, time, durationMinutes: minutes, location: location.trim(), notes: notes.trim() });
      setSent(booking);
      onChanged();
      // Let the trainer know right in the chat.
      void sendMatchMessage(matchId, `📅 Session request: ${bookingLine(booking)} at ${booking.location}${booking.price != null ? ` · $${booking.price}` : ""}`).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the request. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function act(booking: TrainerBooking, status: "confirmed" | "declined" | "cancelled") {
    setBusy(booking.id); setError(null);
    try {
      await setBookingStatus(booking.id, status);
      onChanged();
      const text = status === "confirmed" ? `✅ Confirmed: ${bookingLine(booking)}`
        : status === "declined" ? `❌ Can't make it: ${bookingLine(booking)}`
        : `Cancelled: ${bookingLine(booking)}`;
      void sendMatchMessage(matchId, text).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update the booking. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView enabled={Platform.OS !== "web"} behavior="padding" style={[styles.overlay, { backgroundColor: "rgba(0,0,0,0.6)" }]}>
        <View style={[styles.sheet, { backgroundColor: theme.colors.background, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={[styles.header, { borderColor: theme.colors.border }]}>
            <AppText size={20} weight="extrabold" style={{ flex: 1 }}>{sent ? "Request sent" : canBook ? `Book ${firstName}` : `Sessions with ${firstName}`}</AppText>
            <SecondaryButton height={40} fontSize={13} onPress={() => { setSent(null); onClose(); }}>Close</SecondaryButton>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
            <Card>
              <View style={styles.row}>
                {other.photo ? <Avatar source={{ uri: other.photo }} size={48} /> : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText size={17} weight="extrabold">{other.name}</AppText>
                  {other.gym ? <AppText size={13} muted>{other.gym}</AppText> : null}
                </View>
              </View>
              <TrainerSummary profile={other.profile} />
            </Card>

            {sent ? (
              <Card>
                <SectionLabel>Your request</SectionLabel>
                <AppText size={16} weight="bold">{sent.sessionType}</AppText>
                <AppText size={14}>{`${dateLabel(sent.date)} · ${sent.time} · ${sent.durationMinutes} min`}</AppText>
                <AppText size={14} muted>{sent.location}</AppText>
                {sent.price != null ? <AppText size={14} weight="bold">{`$${sent.price}`}</AppText> : null}
                <AppText size={13} muted>{`${firstName} gets your request in your chat and can confirm it there.`}</AppText>
                <SecondaryButton onPress={() => setSent(null)}>Book another session</SecondaryButton>
              </Card>
            ) : canBook ? (
              <>
                <Field label="Session">
                  <View style={styles.chips}>{types.map(item => <Chip key={item} label={item} selected={sessionType === item} onPress={() => setSessionType(item)} />)}</View>
                </Field>
                <Field label="Day">
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {dates.map(item => <Chip key={item} label={dateLabel(item)} selected={date === item} onPress={() => setDate(item)} />)}
                  </ScrollView>
                </Field>
                <Field label="Time">
                  <View style={styles.chips}>{sessionTimes.map(item => <Chip key={item} label={item} selected={time === item} onPress={() => setTime(item)} />)}</View>
                </Field>
                <Field label="Length">
                  <View style={styles.chips}>{sessionLengths.map(item => <Chip key={item} label={`${item} min`} selected={minutes === item} onPress={() => setMinutes(item)} />)}</View>
                </Field>
                <Field label="Where">
                  <Input bordered value={location} onChangeText={setLocation} placeholder="Gym or meeting spot" maxLength={120} />
                </Field>
                <Field label="Notes for your trainer (optional)">
                  <Input bordered multiline value={notes} onChangeText={setNotes} placeholder="Goals, injuries, what you want to work on" maxLength={500} />
                </Field>
                <Card>
                  <AppText size={14} weight="bold">{`${sessionType} · ${dateLabel(date)} · ${time}`}</AppText>
                  <AppText size={13} muted>{`${minutes} min${price != null ? ` · $${price}` : ""}`}</AppText>
                </Card>
                <PrimaryButton disabled={busy !== null} onPress={() => void book()}>{busy === "book" ? "Sending…" : price != null ? `Request booking · $${price}` : "Request booking"}</PrimaryButton>
              </>
            ) : null}

            {error ? <AppText color={theme.colors.danger}>{error}</AppText> : null}

            <View style={{ gap: 10 }}>
              <SectionLabel>{shown.length ? "Upcoming sessions" : "No upcoming sessions yet"}</SectionLabel>
              {shown.map(item => {
                const iAmTrainer = item.trainerId === me;
                return (
                  <Card key={item.id}>
                    <View style={styles.row}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText size={14} weight="bold">{item.sessionType}</AppText>
                        <AppText size={13} muted>{`${dateLabel(item.date)} · ${item.time} · ${item.durationMinutes} min${item.price != null ? ` · $${item.price}` : ""}`}</AppText>
                        <AppText size={13} muted>{item.location}</AppText>
                        {item.notes ? <AppText size={13}>{`“${item.notes}”`}</AppText> : null}
                      </View>
                      <View style={[styles.badge, { backgroundColor: item.status === "confirmed" ? theme.colors.primaryTint : theme.colors.surfaceRaised }]}>
                        <AppText size={11} weight="extrabold" color={item.status === "confirmed" ? theme.colors.accent : theme.colors.muted}>{statusLabel[item.status]}</AppText>
                      </View>
                    </View>
                    {item.status === "requested" && iAmTrainer ? (
                      <View style={styles.row}>
                        <PrimaryButton height={38} fontSize={13} style={{ flex: 1 }} disabled={busy !== null} onPress={() => void act(item, "confirmed")}>Confirm</PrimaryButton>
                        <SecondaryButton height={38} fontSize={13} style={{ flex: 1 }} disabled={busy !== null} onPress={() => void act(item, "declined")}>Decline</SecondaryButton>
                      </View>
                    ) : (
                      <View style={styles.row}>
                        {item.status === "requested" ? <AppText size={12} muted style={{ flex: 1 }}>{`Waiting for ${firstName} to confirm`}</AppText> : <View style={{ flex: 1 }} />}
                        <SecondaryButton height={36} fontSize={12} disabled={busy !== null} onPress={() => void act(item, "cancelled")}>Cancel</SecondaryButton>
                      </View>
                    )}
                  </Card>
                );
              })}
              {past.length ? <AppText size={12} muted>{`${past.length} cancelled or declined`}</AppText> : null}
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", alignItems: "center" },
  sheet: { width: "100%", maxWidth: 480, height: "92%", borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderBottomWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
});
