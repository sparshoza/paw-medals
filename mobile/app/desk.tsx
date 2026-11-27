import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { problemMessage } from "../src/api/messages";
import { asProblem, unwrap } from "../src/api/problem";
import { qk, useFlaggedRuns, useFulfilment } from "../src/api/queries";
import type { components } from "../src/api/schema";
import { flagCopy, fulfilmentItemText } from "../src/domain/copy";
import { durationText } from "../src/domain/units";
import { useApi } from "../src/session/session";
import { announce } from "../src/ui/a11y";
import { AppText } from "../src/ui/AppText";
import { Button } from "../src/ui/Button";
import { ColourCard } from "../src/ui/ColourCard";
import { Check } from "../src/ui/icons";
import { InlineNotice } from "../src/ui/InlineNotice";
import { PlaceholderBlock } from "../src/ui/PlaceholderBlock";
import { QueryState } from "../src/ui/QueryState";
import { ROUTE_TITLES } from "../src/ui/routeTitles";
import { Screen } from "../src/ui/Screen";
import { Sheet } from "../src/ui/Sheet";
import { StatusChip } from "../src/ui/StatusChip";
import { colour, space } from "../src/ui/tokens";

type Flagged = components["schemas"]["FlaggedRunOut"];
type Order = components["schemas"]["FulfilmentOut"];

/** How long the Shipped confirmation stays before the row leaves the list. */
const SHIPPED_LINGER_MS = 1500;

function HeldCard({
  run,
  busy,
  onApprove,
  onReject,
}: {
  run: Flagged;
  busy: boolean;
  onApprove(): void;
  onReject(): void;
}) {
  const decided = run.flags.includes("rejected");
  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading" level={3}>
          {run.dog_name}
        </AppText>
        <AppText variant="body">{run.race_title}</AppText>
        <AppText variant="tabular">
          {run.elapsed_s === null ? "No time recorded" : durationText(run.elapsed_s)}
        </AppText>
        <View style={styles.flags}>
          {run.flags.map((flag) => (
            <AppText key={flag} variant="body">
              {flagCopy(flag)}
            </AppText>
          ))}
        </View>
        {decided ? (
          <StatusChip status="leftOut" />
        ) : (
          <View style={styles.actions}>
            <Button
              kind="primary"
              label="Count this run"
              pendingLabel="Saving"
              pending={busy}
              disabled={busy}
              onPress={onApprove}
            />
            <Button kind="secondary" label="Leave it out" disabled={busy} onPress={onReject} />
          </View>
        )}
      </View>
    </ColourCard>
  );
}

function OrderRow({
  order,
  shipped,
  busy,
  onShip,
}: {
  order: Order;
  shipped: boolean;
  busy: boolean;
  onShip(): void;
}) {
  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading" level={3}>
          {order.dog_name}
        </AppText>
        <AppText variant="body">{order.title}</AppText>
        <AppText variant="small" colour="inkMuted">
          {order.items.map(fulfilmentItemText).join(", ")}
        </AppText>
        {shipped ? (
          <View style={styles.confirmed}>
            <Check size={20} colour={colour.navy} />
            <AppText variant="bodyStrong">Shipped</AppText>
          </View>
        ) : (
          <Button
            kind="secondary"
            label="Mark as shipped"
            pendingLabel="Saving"
            pending={busy}
            disabled={busy}
            onPress={onShip}
          />
        )}
      </View>
    </ColourCard>
  );
}

export default function ReviewDesk() {
  const api = useApi();
  const client = useQueryClient();
  const flagged = useFlaggedRuns();
  const fulfilment = useFulfilment();
  const [busy, setBusy] = useState<string[]>([]);
  // A copy of each order just marked shipped, kept until the refetch has landed and the linger is over.
  const [shipped, setShipped] = useState<Order[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; runId: string } | null>(null);
  // Stable mutable sets (held in state, not refs, so handlers may close over them during render).
  const [inflight] = useState(() => new Set<string>());
  const [timers] = useState(() => new Set<ReturnType<typeof setTimeout>>());
  const [life] = useState({ closed: false });

  useEffect(() => {
    life.closed = false;
    return () => {
      life.closed = true;
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, [timers, life]);

  // A conflict message goes once the refreshed list no longer holds the run it was about.
  const heldIds = flagged.data?.map((r) => r.id);
  const gone =
    notice !== null && notice.runId !== "" && heldIds !== undefined && !flagged.isFetching && !heldIds.includes(notice.runId);
  const shownNotice = notice && !gone ? notice : null;

  /** Runs one action per id at a time; a second press while one is out does nothing. */
  async function guarded(id: string, work: () => Promise<void>) {
    if (inflight.has(id)) return;
    inflight.add(id);
    setBusy((b) => [...b, id]);
    try {
      await work();
    } finally {
      inflight.delete(id);
      setBusy((b) => b.filter((x) => x !== id));
    }
  }

  /** An approved run is ranked, so runs, every board and the orders to pack all change. */
  function refreshAfterDecision() {
    return Promise.all([
      client.invalidateQueries({ queryKey: qk.flaggedRuns() }),
      client.invalidateQueries({ queryKey: qk.runs() }),
      client.invalidateQueries({ queryKey: ["leaderboard"] }),
      client.invalidateQueries({ queryKey: qk.fulfilment() }),
    ]);
  }

  async function decide(run: Flagged, approve: boolean) {
    await guarded(run.id, async () => {
      try {
        unwrap(
          await api.POST("/api/v1/admin/runs/{run_id}/decision", {
            params: { path: { run_id: run.id } },
            body: { approve },
          }),
        );
        setNotice(null);
      } catch (e) {
        setNotice({ text: problemMessage(asProblem(e)), runId: run.id });
      }
      await refreshAfterDecision();
    });
  }

  async function ship(order: Order) {
    await guarded(order.id, async () => {
      try {
        unwrap(
          await api.POST("/api/v1/admin/fulfilment/{item_id}/shipped", {
            params: { path: { item_id: order.id } },
          }),
        );
      } catch (e) {
        setNotice({ text: problemMessage(asProblem(e)), runId: "" });
        await client.invalidateQueries({ queryKey: qk.fulfilment() });
        return;
      }
      setNotice(null);
      setShipped((s) => [...s.filter((o) => o.id !== order.id), order]);
      announce("Shipped");
      // Refresh now, so leaving early still refreshes; the row stays until the new list has landed.
      await client.invalidateQueries({ queryKey: qk.fulfilment() });
      // The screen may have closed during the refetch; a timer made now would escape cleanup.
      if (life.closed) return;
      const t = setTimeout(() => {
        timers.delete(t);
        setShipped((s) => s.filter((o) => o.id !== order.id));
      }, SHIPPED_LINGER_MS);
      timers.add(t);
    });
  }

  const pending = fulfilment.data ?? [];
  const orders = [...pending, ...shipped.filter((o) => !pending.some((p) => p.id === o.id))];

  const target = flagged.data?.find((r) => r.id === confirming);

  return (
    <Screen ground="light" title={ROUTE_TITLES["/desk"]}>
      <View style={styles.stack}>
        <AppText variant="bodyStrong">This desk only sees your sandbox.</AppText>
        <AppText variant="body">
          In this demo you play the reviewer for your own runs and orders. Shipping is simulated: nothing is
          really posted.
        </AppText>
      </View>
      {shownNotice ? <InlineNotice kind="error">{shownNotice.text}</InlineNotice> : null}

      <AppText variant="h3" role="heading" level={2}>
        Held runs
      </AppText>
      <QueryState query={flagged} ground="light" placeholder={<PlaceholderBlock height={180} />}>
        {(flagged.data ?? []).length === 0 ? (
          <AppText variant="body">
            No runs are held. Try the track that skips ahead 140 m to see one land here.
          </AppText>
        ) : (
          (flagged.data ?? []).map((run) => (
            <HeldCard
              key={run.id}
              run={run}
              busy={busy.includes(run.id)}
              onApprove={() => void decide(run, true)}
              onReject={() => setConfirming(run.id)}
            />
          ))
        )}
      </QueryState>

      <AppText variant="h3" role="heading" level={2}>
        To pack and ship
      </AppText>
      <QueryState query={fulfilment} ground="light" placeholder={<PlaceholderBlock height={180} />}>
        {orders.length === 0 ? (
          <AppText variant="body">Nothing to ship yet. Finishers show up here.</AppText>
        ) : (
          orders.map((order) => (
            <OrderRow
              key={order.id}
              order={order}
              shipped={shipped.some((o) => o.id === order.id)}
              busy={busy.includes(order.id)}
              onShip={() => void ship(order)}
            />
          ))
        )}
      </QueryState>

      <Sheet
        open={target !== undefined}
        onClose={() => setConfirming(null)}
        title="Leave this run out?"
      >
        <View style={styles.stack}>
          <AppText variant="body">
            {target ? `${target.dog_name}'s run will not be ranked. ` : ""}This cannot be undone.
          </AppText>
          <Button
            kind="primary"
            label="Yes, leave it out"
            onPress={() => {
              const run = target;
              setConfirming(null);
              if (run) void decide(run, false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s8 },
  flags: { gap: space.s4 },
  actions: { gap: space.s8 },
  confirmed: { flexDirection: "row", alignItems: "center", gap: space.s8 },
});
