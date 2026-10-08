import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const env = parseEnv(readFileSync(".env.local", "utf8"));
assert.equal(new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname, "fjiphdqfbpixumcxgufv.supabase.co");
const options = { db: { schema: "ekiden" }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const writer = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
const viewer = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, options);
const raceId = randomUUID(), observerId = randomUUID(), teamId = randomUUID(), sessionId = randomUUID(), recordId = randomUUID();
const received = new Set();
let channel;
async function insert(table, row) {
  const { data, error } = await writer.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.code}`);
  assert.equal(data.id, row.id);
}
try {
  await insert("races", { id: raceId, name: "DB移行動作確認（自動削除）", category: "male" });
  await insert("teams", { id: teamId, race_id: raceId, name: "検証チーム", display_order: 0, color: "#123456", accent_color: "#abcdef" });
  channel = viewer.channel(`migration-check:${raceId}`);
  let postgresReady;
  const ready = new Promise((resolve) => { postgresReady = resolve; });
  channel.on("system", {}, (event) => {
    if (event.status === "ok" && event.message === "Subscribed to PostgreSQL") postgresReady();
  });
  for (const table of ["observers", "measurement_sessions", "measurement_records"]) {
    channel.on("postgres_changes", { event: "INSERT", schema: "ekiden", table }, (event) => {
      if ([observerId, sessionId, recordId].includes(event.new.id)) received.add(table);
    });
  }
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Realtime subscription timeout")), 20000);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") { clearTimeout(timeout); resolve(); }
      if (["CHANNEL_ERROR", "TIMED_OUT"].includes(status)) { clearTimeout(timeout); reject(new Error(status)); }
    });
  });
  // Channel join can precede PostgreSQL's first subscription initialization.
  await Promise.race([ready, new Promise((_, reject) => {
    const timeout = setTimeout(() => reject(new Error("PostgreSQL subscription timeout")), 20000);
    ready.then(() => clearTimeout(timeout));
  })]);
  await insert("observers", { id: observerId, race_id: raceId, name: "検証" });
  await insert("measurement_sessions", { id: sessionId, race_id: raceId, observer_id: observerId, location_memo: "検証場所", comment: "移行検証" });
  await insert("measurement_records", { id: recordId, session_id: sessionId, team_id: teamId, measured_at_ms: Date.now() });
  const until = Date.now() + 20000;
  while (received.size < 3 && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(received.size, 3, "Realtime must deliver changes for all three tables");
  const flushed = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/measurement_records`, {
    method: "POST", keepalive: true,
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json", "Content-Profile": "ekiden", Prefer: "return=minimal,resolution=merge-duplicates" },
    body: JSON.stringify({ id: recordId, session_id: sessionId, team_id: teamId, measured_at_ms: Date.now() }),
  });
  assert.equal(flushed.status, 200, "page-leave record POST updates an existing record");
  const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/measurement_sessions?id=eq.${sessionId}&status=eq.measuring`, {
    method: "PATCH", keepalive: true,
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json", "Content-Profile": "ekiden", Prefer: "return=minimal" },
    body: JSON.stringify({ status: "completed", completed_at: new Date().toISOString() }),
  });
  assert.equal(response.status, 204, "page-leave PATCH");
  const { data: saved, error } = await viewer.from("measurement_sessions").select("*, measurement_records(*)").eq("id", sessionId).single();
  assert.equal(error, null);
  assert.equal(saved.status, "completed");
  assert.equal(saved.location_memo, "検証場所");
  assert.equal(saved.measurement_records.length, 1);
  const emptyId = randomUUID();
  await insert("measurement_sessions", { id: emptyId, race_id: raceId, observer_id: observerId });
  const deleted = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/measurement_sessions?id=eq.${emptyId}&status=eq.measuring`, {
    method: "DELETE", keepalive: true,
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Profile": "ekiden", Prefer: "return=minimal" },
  });
  assert.equal(deleted.status, 204, "page-leave DELETE");
  const { count } = await viewer.from("measurement_sessions").select("id", { count: "exact", head: true }).eq("id", emptyId);
  assert.equal(count, 0);
  const denied = await writer.schema("knowledge").from("documents").select("id").limit(1);
  assert.equal(denied.error?.code, "PGRST106", "INBOX private schema must remain unexposed");
  for (const table of ["device_profiles", "device_observers", "race_presets", "blocked_devices", "blocked_observers"]) {
    const { error } = await viewer.from(table).select("*").limit(1);
    assert.equal(error, null, `${table} must be accessible in the shared schema`);
  }
  console.log("Verified anonymous CRUD, foreign-key joins, three Realtime subscriptions, page-leave POST/PATCH/DELETE, all main feature tables, and INBOX schema isolation.");
} finally {
  if (channel) await viewer.removeChannel(channel);
  const { error } = await writer.from("races").delete().eq("id", raceId);
  if (error) throw new Error(`Test cleanup: ${error.code}`);
  for (const [table, id] of [["races", raceId], ["teams", teamId], ["observers", observerId], ["measurement_sessions", sessionId], ["measurement_records", recordId]]) {
    const { count, error } = await writer.from(table).select("id", { count: "exact", head: true }).eq("id", id);
    assert.equal(error, null);
    assert.equal(count, 0, `Cleanup ${table}`);
  }
  console.log("Verification data removed.");
  viewer.realtime.disconnect();
  writer.realtime.disconnect();
}
