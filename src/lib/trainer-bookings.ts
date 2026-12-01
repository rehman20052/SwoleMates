import { supabase } from "./supabase";

// Trainer bookings (supabase/trainer-bookings.sql). A client requests a session with a matched
// trainer; the trainer confirms or declines; either can cancel. Both people see the same list.
export type BookingStatus = "requested" | "confirmed" | "declined" | "cancelled";
export type TrainerBooking = {
  id: string;
  matchId: string;
  clientId: string;
  trainerId: string;
  sessionType: string;
  date: string;          // YYYY-MM-DD
  time: string;          // e.g. "7:30 AM"
  durationMinutes: number;
  location: string;
  notes: string;
  price: number | null;
  status: BookingStatus;
  cancelledBy: string | null;
  createdAt: string;
};

export const sessionTypes = ["1-on-1 training", "Form check", "Program design", "Partner session"] as const;
export const sessionTimes = ["6:00 AM", "7:30 AM", "9:00 AM", "12:00 PM", "5:00 PM", "6:30 PM", "8:00 PM"] as const;
export const sessionLengths = [30, 45, 60, 90] as const;

type Row = {
  booking_id: string; match_id: string; client_id: string; trainer_id: string; session_type: string;
  session_date: string; session_time: string; duration_minutes: number; location: string; notes: string;
  price: number | null; status: BookingStatus; cancelled_by: string | null; created_at: string;
};
const fromRow = (row: Row): TrainerBooking => ({
  id: row.booking_id, matchId: row.match_id, clientId: row.client_id, trainerId: row.trainer_id,
  sessionType: row.session_type, date: row.session_date, time: row.session_time, durationMinutes: row.duration_minutes,
  location: row.location, notes: row.notes, price: row.price, status: row.status, cancelledBy: row.cancelled_by,
  createdAt: row.created_at,
});

function bookingError(error: { code?: string; message?: string }) {
  if (["42P01", "PGRST202", "PGRST205"].includes(error.code ?? "")) {
    return new Error("Trainer bookings aren't set up yet. Run supabase/trainer-bookings.sql in Supabase.");
  }
  return new Error(error.message || "Couldn't update the booking. Check your connection and try again.");
}

export async function listMatchBookings(matchId: string): Promise<TrainerBooking[]> {
  const { data, error } = await supabase.from("trainer_booking").select("*").eq("match_id", matchId)
    .order("session_date", { ascending: true }).order("created_at", { ascending: true });
  if (error) throw bookingError(error);
  return ((data ?? []) as Row[]).map(fromRow);
}

export async function requestBooking(matchId: string, details: { sessionType: string; date: string; time: string; durationMinutes: number; location: string; notes: string }) {
  const { data, error } = await supabase.rpc("request_trainer_booking", {
    p_match_id: matchId, p_session_type: details.sessionType, p_date: details.date, p_time: details.time,
    p_minutes: details.durationMinutes, p_location: details.location, p_notes: details.notes,
  });
  if (error) throw bookingError(error);
  return fromRow(data as Row);
}

export async function setBookingStatus(bookingId: string, status: "confirmed" | "declined" | "cancelled") {
  const { data, error } = await supabase.rpc("set_trainer_booking_status", { p_booking_id: bookingId, p_status: status });
  if (error) throw bookingError(error);
  return fromRow(data as Row);
}

// Calls `onChange` whenever a booking in this match is added or changes.
export function subscribeMatchBookings(matchId: string, onChange: () => void) {
  const channel = supabase.channel(`trainer-bookings-${matchId}-${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "trainer_booking", filter: `match_id=eq.${matchId}` }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

// $45 for 45 minutes at $60/hr, rounded to the nearest dollar.
export function sessionPrice(rate: string | undefined, minutes: number) {
  const hourly = Number(rate);
  return Number.isFinite(hourly) && hourly > 0 ? Math.round((hourly * minutes) / 60) : null;
}

// The next `count` days starting tomorrow, as YYYY-MM-DD in local time.
export function upcomingDates(count = 10, from = new Date()) {
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + index + 1);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  });
}

export function dateLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// One-line summary used in chat messages: "Form check · Tue, Dec 2 · 7:30 AM (45 min)".
export function bookingLine(booking: Pick<TrainerBooking, "sessionType" | "date" | "time" | "durationMinutes">) {
  return `${booking.sessionType} · ${dateLabel(booking.date)} · ${booking.time} (${booking.durationMinutes} min)`;
}
