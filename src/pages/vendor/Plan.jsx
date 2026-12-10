import { useMemo, useState } from "react";
import { ChefHat, Trash2 } from "lucide-react";
import { Button, Card, EmptyState, ErrorState, Input } from "../../components/ui";
import { OrderCardSkeleton } from "../../components/cards";
import { niceDay } from "../../config";
import { api } from "../../lib/api";
import { useAsync } from "../../lib/hooks";

const SLOT_LABEL = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };

/** Per pickup day: how many portions of each dish to cook, by time slot, plus a shopping checklist. */
export function VPlan() {
    const orders = useAsync(() => api.orders({ scope: "vendor", limit: 200 }), []);
    const [today] = useState(() => new Date().toISOString().slice(0, 10));
    const days = useMemo(() => {
        const live = (orders.data || []).filter(
            (o) =>
                !o.cancelledAt &&
                o.status !== "cancelled" &&
                ["paid", "released"].includes(o.payment?.status) &&
                (o.prepStage || "accepted") !== "collected" &&
                (o.pickupDay || "") >= today
        );
        const byDay = {};
        for (const o of live) {
            const d = (byDay[o.pickupDay] ||= { day: o.pickupDay, orders: 0, dishes: {}, slots: {} });
            d.orders += 1;
            d.slots[o.pickupSlot] = (d.slots[o.pickupSlot] || 0) + 1;
            for (const l of o.lines || []) {
                d.dishes[l.name] = (d.dishes[l.name] || 0) + Number(l.qty || 0);
            }
        }
        return Object.values(byDay).sort((a, b) => a.day.localeCompare(b.day));
    }, [orders.data, today]);

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold">Batch plan</h1>
                    <p className="text-sm text-ink-2">
                        What to cook for each pickup day, from paid orders only.
                    </p>
                </div>
                {days.length > 0 && (
                    <Button variant="outline" size="sm" onClick={() => window.print()}>
                        Print
                    </Button>
                )}
            </div>
            {orders.error ? (
                <ErrorState onRetry={orders.retry} />
            ) : orders.loading && !orders.data ? (
                <div className="space-y-3" aria-hidden="true">
                    <OrderCardSkeleton />
                    <OrderCardSkeleton />
                </div>
            ) : days.length ? (
                days.map((d) => <PlanDay key={d.day} plan={d} />)
            ) : (
                <EmptyState
                    icon={ChefHat}
                    title="Nothing to cook yet"
                    text="When students pay for orders, your portions for each pickup day add up here."
                />
            )}
        </div>
    );
}

function PlanDay({ plan }) {
    const key = `stew.shop.${plan.day}`;
    const [items, setItems] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem(key) || "[]");
        } catch {
            return [];
        }
    });
    const [text, setText] = useState("");
    const save = (next) => {
        setItems(next);
        localStorage.setItem(key, JSON.stringify(next));
    };
    const dishes = Object.entries(plan.dishes).sort((a, b) => b[1] - a[1]);
    const total = dishes.reduce((s, [, n]) => s + n, 0);
    return (
        <Card className="space-y-4" aria-labelledby={`plan-${plan.day}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`plan-${plan.day}`} className="text-lg font-extrabold">
                    {niceDay(plan.day)}
                </h2>
                <p className="text-sm text-ink-2">
                    {plan.orders} order{plan.orders > 1 ? "s" : ""} · {total} portion{total > 1 ? "s" : ""}
                </p>
            </div>
            <table className="w-full text-left text-sm">
                <caption className="sr-only">Portions to cook for {niceDay(plan.day)}</caption>
                <thead className="text-xs text-ink-3">
                    <tr><th className="py-1">Dish</th><th className="py-1 text-right">Portions</th></tr>
                </thead>
                <tbody>
                    {dishes.map(([name, n]) => (
                        <tr key={name} className="border-t border-line">
                            <td className="py-2 font-semibold">{name}</td>
                            <td className="num py-2 text-right text-lg font-black">{n}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="text-xs text-ink-2">
                Pickups: {Object.entries(plan.slots).map(([s, n]) => `${SLOT_LABEL[s] || s} ${n}`).join(" · ")}
            </p>
            <div className="space-y-2 border-t border-line pt-3">
                <h3 className="font-bold">Shopping list</h3>
                {items.length > 0 && (
                    <ul className="space-y-1">
                        {items.map((it, i) => (
                            <li key={i} className="flex items-center gap-3">
                                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm">
                                    <input
                                        type="checkbox"
                                        className="h-5 w-5 accent-brand"
                                        checked={it.done}
                                        onChange={() => save(items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                                    />
                                    <span className={it.done ? "text-ink-3 line-through" : ""}>{it.text}</span>
                                </label>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Remove ${it.text}`}
                                    onClick={() => save(items.filter((_, j) => j !== i))}
                                >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const t = text.trim();
                        if (!t) return;
                        save([...items, { text: t.slice(0, 80), done: false }]);
                        setText("");
                    }}
                >
                    <Input
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="e.g. 3 bunches kontomire"
                        aria-label={`Add to the shopping list for ${niceDay(plan.day)}`}
                        maxLength={80}
                    />
                    <Button type="submit" variant="outline">Add</Button>
                </form>
                <p className="text-[11px] text-ink-3">Saved on this phone only.</p>
            </div>
        </Card>
    );
}
