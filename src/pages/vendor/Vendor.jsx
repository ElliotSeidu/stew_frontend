import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import {
    Bell,
    Check,
    ChefHat,
    CircleCheck,
    Clock,
    MapPin,
    MessageSquare,
    Package,
    ShoppingBasket,
    Wallet,
    Trash2,
    LogOut,
} from "lucide-react";
import {
    Badge,
    Button,
    Card,
    ConfirmDialog,
    EmptyState,
    ErrorState,
    Field,
    Food,
    Input,
    KitchenLogo,
    Modal,
    Price,
    Select,
    Switch,
    Textarea,
    TruncationNotice,
} from "../../components/ui";
import { OrderCardSkeleton } from "../../components/cards";
import PushSwitch from "../../components/PushSwitch";
import { ALLERGENS, DIETS } from "../../lib/tags";
import { CAMPUS, PICKUP_SLOTS, niceDay, FEE_RATE } from "../../config";
import { useAuth, useToast } from "../../context/Providers";
import { api, getServerNowMs } from "../../lib/api";
import { useAsync } from "../../lib/hooks";
import { CATEGORIES, PREP_STAGES, stageIndex } from "../../lib/mockData";
import { formatReceivedAgo } from "../../lib/receivedAgo";
import { fileToSquareDataUrl, fileToWideDataUrl } from "../../lib/upload";
import { money, timeAgo } from "../../lib/utils";

/* ---------- Vendor application (student side) ---------- */
const HYGIENE = [
    "My cooking area and surfaces are cleaned before every batch.",
    "I wash my hands and use clean utensils and containers.",
    "I keep cooked food covered and at safe temperatures.",
    "I never sell expired or spoiled food.",
    "I will tell customers about common allergens I know of (eggs, fish, nuts, gluten).",
    "I use clean, sealed packaging for handover.",
];
const fileCls =
    "block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-3 file:py-2 file:font-semibold file:text-brand-strong";

const toList = (s) =>
    String(s || "")
        .split(/[,\n]/)
        .map((x) => x.trim())
        .filter(Boolean);

const pickupSlotLabel = (id) => PICKUP_SLOTS.find((x) => x.id === id)?.label;

// The cached user never holds payout, reference ID or kitchen photos, so a form built from it can be
// empty. Pages that SAVE those fields wait for a fresh /auth/me/ first and are told when it failed.
function useFreshProfile() {
    const auth = useAuth();
    const updateRef = useRef(auth.updateUser);
    useEffect(() => {
        updateRef.current = auth.updateUser;
    });
    const [state, setState] = useState({ loaded: false, error: false, user: null });
    const aliveRef = useRef(true);
    useEffect(() => {
        aliveRef.current = true;
        return () => {
            aliveRef.current = false;
        };
    }, []);
    const load = useCallback(() => {
        const tokenAtStart = localStorage.getItem("stew.token");
        api.me()
            .then((u) => {
                // Signed out or switched account while the request was in flight: drop the answer.
                if (!aliveRef.current || localStorage.getItem("stew.token") !== tokenAtStart) return;
                const clean = updateRef.current(u);
                setState({ loaded: true, error: false, user: clean });
            })
            .catch(() => {
                if (aliveRef.current) setState((s) => ({ ...s, error: true }));
            });
    }, []);
    useEffect(() => {
        load();
    }, [load]);
    return { ...state, reload: load };
}

export function Apply() {
    const [logo, setLogo] = useState(authUserLogo);
    const auth = useAuth();
    const nav = useNavigate();
    const toast = useToast();
    function authUserLogo() {
        return null;
    }
    const {
        register,
        handleSubmit,
        setError,
        clearErrors,
        watch,
        formState: { errors, isSubmitting },
    } = useForm({
        mode: "onTouched",
        defaultValues: {
            kitchen: auth.user?.kitchenName || "",
            hall: auth.user?.area || auth.user?.hall || "",
            sells: (auth.user?.sells || []).join(", "),
            payout: auth.user?.payout || auth.user?.phone || "",
            checklist: [],
        },
    });
    const kitchenName = watch("kitchen") || auth.user?.kitchenName || "";
    const onSubmit = async (d) => {
        try {
            const res = await api.applyVendor({
                ...d,
                sells: toList(d.sells),
                logo: logo || undefined,
                kitchenPhoto: d.kitchenPhoto?.[0]?.name,
            });
            const activated = await api.markVendor().catch(() => null);
            const serverUser = res?.user || (activated?.id ? activated : null);
            if (serverUser) {
                auth.updateUser(serverUser);
            } else if (auth.user) {
                const nextAccountType =
                    auth.user.accountType === "customer"
                        ? "both"
                        : auth.user.accountType || "vendor";
                auth.updateUser({
                    ...auth.user,
                    isVendor: true,
                    role: auth.user.isAdmin ? auth.user.role : "vendor",
                    accountType: nextAccountType,
                    kitchenName: d.kitchen,
                    hall: d.hall,
                    area: d.hall,
                    bio: d.about,
                    payout: d.payout,
                    sells: toList(d.sells),
                    logo: logo || auth.user.logo,
                    vendorId: auth.user.vendorId || "pending",
                    kitchenOpen: false,
                    vendorActive: false,
                });
            }
            const isPending = res?.status === "pending" || serverUser?.vendorActive === false;
            toast(
                isPending
                    ? "Application submitted! Your kitchen is pending admin approval."
                    : "Your kitchen is now open! Welcome to your dashboard."
            );
            nav("/app/vendor", { replace: true });
        } catch (e) {
            setError("root", { message: e.message });
        }
    };
    return (
        <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="mx-auto max-w-lg space-y-5"
        >
            <div>
                <h1 className="text-2xl font-extrabold">Set up your kitchen</h1>
                <p className="mt-1 text-sm text-ink-2">
                    Tell students about your kitchen, what you cook, and confirm
                    our campus food-hygiene standards.
                </p>
            </div>
            <Card className="space-y-4">
                <Field label="Kitchen name" error={errors.kitchen}>
                    <Input
                        invalid={errors.kitchen}
                        placeholder="e.g. Auntie Ama's Soup Pot"
                        {...register("kitchen", {
                            required: "Enter a kitchen name",
                            minLength: { value: 3, message: "Too short" },
                        })}
                    />
                </Field>
                <Field
                    label="Kitchen logo (optional)"
                    error={errors.logo}
                    hint="A photo of your kitchen or your own logo. Without one we show your kitchen initials."
                >
                    <div className="flex items-center gap-3">
                        <KitchenLogo
                            vendor={{ name: kitchenName, logo }}
                            size="h-14 w-14"
                        />
                        <input
                            type="file"
                            accept="image/*"
                            className={fileCls}
                            onChange={async (e) => {
                                try {
                                    clearErrors("logo");
                                    const f = e.target.files?.[0];
                                    if (!f) {
                                        setLogo(null);
                                        return;
                                    }
                                    setLogo(await fileToSquareDataUrl(f, 256));
                                } catch (err) {
                                    setLogo(null);
                                    setError("logo", { message: err.message });
                                }
                            }}
                        />
                    </div>
                </Field>
                <Field label="Where do you cook from?" error={errors.hall}>
                    <Select
                        invalid={errors.hall}
                        defaultValue=""
                        {...register("hall", { required: "Choose a location" })}
                    >
                        <option value="" disabled>
                            Select…
                        </option>
                        {CAMPUS.areas.map((h) => (
                            <option key={h}>{h}</option>
                        ))}
                    </Select>
                </Field>
                <Field
                    label="What do you cook?"
                    error={errors.sells}
                    hint="Your own dishes, separated by commas. e.g. Palm nut soup, Groundnut soup, Fufu"
                >
                    <Input
                        invalid={errors.sells}
                        placeholder="Palm nut soup, Groundnut soup, Fufu"
                        {...register("sells", {
                            required: "Tell us what you cook",
                            validate: (v) =>
                                toList(v).length > 0 || "Add at least one dish",
                        })}
                    />
                </Field>
                <Field
                    label="Tell students about your pot"
                    error={errors.about}
                    hint="At least 30 characters"
                >
                    <Textarea
                        invalid={errors.about}
                        {...register("about", {
                            required: "Tell us about your cooking",
                            minLength: {
                                value: 30,
                                message:
                                    "Add a bit more detail (30+ characters)",
                            },
                        })}
                    />
                </Field>
                <Field label="Payout MoMo number" error={errors.payout}>
                    <Input
                        type="tel"
                        invalid={errors.payout}
                        {...register("payout", {
                            required: "Enter a payout number",
                            setValueAs: (v) => v.replace(/\s/g, ""),
                            pattern: {
                                value: CAMPUS.phoneRe,
                                message: "Enter a valid Ghana mobile number",
                            },
                        })}
                    />
                </Field>
                <div className="rounded-lg bg-surface-2 p-3 text-xs text-ink-2">
                    STEW verifies kitchens via your campus email and an admin check. We never collect photos of student IDs or identity documents.
                </div>
            </Card>

            <Card className="space-y-3">
                <h2 className="font-bold">Hygiene checklist</h2>
                <p className="text-xs text-ink-3">
                    Every item must be ticked before opening your kitchen.
                </p>
                <fieldset className="space-y-2">
                    <legend className="sr-only">Hygiene checklist</legend>
                    {HYGIENE.map((h, i) => (
                        <label
                            key={h}
                            className="flex items-start gap-2 text-sm text-ink-2"
                        >
                            <input
                                type="checkbox"
                                value={i}
                                className="mt-1 h-4 w-4 accent-brand"
                                {...register("checklist", {
                                    validate: (v) =>
                                        (v || []).length === HYGIENE.length ||
                                        "Please confirm every item",
                                })}
                            />
                            {h}
                        </label>
                    ))}
                </fieldset>
                {errors.checklist && (
                    <p role="alert" className="text-xs font-medium text-bad">
                        {errors.checklist.message}
                    </p>
                )}
                <Field
                    label="Photo of your cooking area"
                    error={errors.kitchenPhoto}
                    hint="Show where you prepare the food"
                >
                    <input
                        type="file"
                        accept="image/*"
                        className={fileCls}
                        {...register("kitchenPhoto", {
                            required: "Upload a photo of your cooking area",
                        })}
                    />
                </Field>
                <div>
                    <label className="flex items-start gap-2 text-sm text-ink-2">
                        <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 accent-brand"
                            {...register("hygiene", {
                                required: "Please confirm",
                            })}
                        />
                        <span>
                            I agree to the{" "}
                            <Link
                                to="/app/legal/food-safety"
                                className="font-semibold text-brand-strong underline"
                            >
                                Food Safety Standards
                            </Link>{" "}
                            and{" "}
                            <Link
                                to="/app/legal/vendor-terms"
                                className="font-semibold text-brand-strong underline"
                            >
                                Vendor Terms
                            </Link>
                            .
                        </span>
                    </label>
                    {errors.hygiene && (
                        <p
                            role="alert"
                            className="mt-1 text-xs font-medium text-bad"
                        >
                            {errors.hygiene.message}
                        </p>
                    )}
                </div>
            </Card>
            {errors.root && (
                <p
                    role="alert"
                    className="rounded-lg bg-bad-soft p-3 text-sm font-medium text-bad"
                >
                    {errors.root.message}
                </p>
            )}
            <Button type="submit" className="w-full" loading={isSubmitting}>
                Open my kitchen
            </Button>
            <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                    auth.logout();
                    nav("/app/login");
                }}
            >
                Log out
            </Button>
        </form>
    );
}

/* ---------- Chef order queue ---------- */
const STAGE_ICON = {
    accepted: Check,
    shopping: ShoppingBasket,
    cooking: ChefHat,
    packing: Package,
    ready: Bell,
    collected: CircleCheck,
};

function normalizeVendorOrder(o) {
    if (!o) return o;
    const stage = o.prepStage || o.stage || "accepted";
    const payStatus = o.payment?.status;
    return {
        ...o,
        code: o.code || o.id,
        stage,
        prepStage: stage,
        paid: o.paid ?? (payStatus === "paid" || payStatus === "released"),
        items:
            o.items ||
            (o.lines || []).map((l) => `${l.qty}× ${l.name}`).join(", "),
        note: o.orderNote || o.note || "",
    };
}

function StageBar({ order, onAdvance, busy }) {
    const cur = stageIndex(order.prepStage);
    const next = PREP_STAGES[cur + 1];
    return (
        <div className="space-y-3">
            <ol className="space-y-1.5">
                {PREP_STAGES.map((s, i) => {
                    const Icon = STAGE_ICON[s.id];
                    const done = i < cur;
                    const active = i === cur;
                    return (
                        <li
                            key={s.id}
                            className="flex items-center gap-2 text-sm"
                        >
                            <span
                                className={
                                    "grid h-6 w-6 shrink-0 place-items-center rounded-full " +
                                    (done
                                        ? "bg-ok text-on-solid"
                                        : active
                                          ? "bg-brand text-on-brand"
                                          : "bg-sunken text-ink-3")
                                }
                            >
                                <Icon className="h-3.5 w-3.5" />
                            </span>
                            <span
                                className={
                                    done || active
                                        ? "font-semibold"
                                        : "text-ink-3"
                                }
                            >
                                {s.label}
                            </span>
                            {order.prepAt?.[s.id] && (
                                <span className="ml-auto text-[11px] text-ink-3">
                                    {timeAgo(order.prepAt[s.id])}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ol>
            {next && next.id !== "collected" ? (
                <Button
                    size="sm"
                    loading={busy}
                    onClick={() => onAdvance(next.id)}
                >
                    Mark: {next.label}
                </Button>
            ) : order.prepStage === "collected" ? (
                <p className="text-xs font-semibold text-ok">
                    Collected. Nothing left to do.
                </p>
            ) : (
                <p className="text-xs font-semibold text-brand-strong">
                    Ready for pickup — enter the student&apos;s 6-digit handover
                    code below to complete.
                </p>
            )}
        </div>
    );
}

function OrderThread({ order, from, onSent }) {
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const listRef = useRef(null);
    const toast = useToast();
    const messages = order.messages || [];
    const prevCountRef = useRef(messages.length);

    useEffect(() => {
        if (listRef.current && messages.length !== prevCountRef.current) {
            prevCountRef.current = messages.length;
            listRef.current.scrollTop = listRef.current.scrollHeight;
        }
    }, [messages.length]);

    const send = async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        try {
            const updated = await api.sendMessage(order.id, { text, from });
            if (updated?.phoneMasked) {
                toast("Phone numbers are hidden in chat for privacy.");
            }
            setText("");
            onSent?.(updated);
        } catch (err) {
            toast(err.message, "bad");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-2">
            <div>
                <p className="flex items-center gap-2 text-sm font-semibold">
                    <MessageSquare className="h-4 w-4 text-brand-strong" />
                    Messages with{" "}
                    {from === "vendor" ? order.customer : "the kitchen"}
                </p>
                <p className="text-xs text-ink-3">
                    Chat here to agree on a safe, public place and time to meet
                    for pickup.
                </p>
                <p className="text-[11px] text-ink-3">
                    Messages in this chat may be reviewed by STEW admins for safety and security.
                </p>
            </div>
            {messages.length ? (
                <ul
                    ref={listRef}
                    className="max-h-56 space-y-2 overflow-y-auto rounded-xl bg-sunken p-3"
                >
                    {messages.map((m, i) => (
                        <li
                            key={i}
                            className={
                                "max-w-[85%] rounded-xl px-3 py-2 text-sm " +
                                (m.from === from
                                    ? "ml-auto bg-brand text-on-brand"
                                    : "bg-surface text-ink")
                            }
                        >
                            <span className="block">{m.text}</span>
                            <span className="mt-0.5 block text-[10px] opacity-70">
                                {m.from === from
                                    ? "You"
                                    : order.customer || "Student"}{" "}
                                · {timeAgo(m.at)}
                            </span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-xs text-ink-3">
                    No messages yet. Message {order.customer || "the student"}{" "}
                    to decide where to meet.
                </p>
            )}
            <form onSubmit={send} className="flex gap-2">
                <Input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    maxLength={500}
                    placeholder="e.g. Let's meet at Commercial Area pharmacy at 5pm"
                    aria-label="Message"
                />
                <Button
                    type="submit"
                    size="sm"
                    loading={busy}
                    disabled={!text.trim()}
                >
                    Send
                </Button>
            </form>
        </div>
    );
}

function HandoffCodeForm({ order, onVerified }) {
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const toast = useToast();

    const verify = async (e) => {
        e.preventDefault();
        const clean = code.trim();
        if (clean.length !== 6) {
            toast("Please enter the 6-digit code", "bad");
            return;
        }
        setBusy(true);
        try {
            const updated = await api.completeByCode(order.id, clean);
            toast("Handoff verified! Payment released.");
            onVerified(updated);
        } catch (err) {
            toast(err.message, "bad");
        } finally {
            setBusy(false);
        }
    };

    if ((order.stage || "accepted") === "collected") return null;

    return (
        <form
            onSubmit={verify}
            className="space-y-2 rounded-xl border border-line bg-surface p-3"
        >
            <p className="text-xs font-bold text-ink">Handover Verification</p>
            <p className="text-xs text-ink-3">
                Enter the student&apos;s 6-digit pickup code to verify handoff
                and release escrow payment.
            </p>
            <div className="flex gap-2">
                <Input
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="6-digit code"
                    maxLength={6}
                    className="text-center font-mono font-bold tracking-widest"
                />
                <Button
                    type="submit"
                    size="sm"
                    loading={busy}
                    disabled={code.length !== 6}
                >
                    Verify code
                </Button>
            </div>
        </form>
    );
}

/** Setup checklist for a new kitchen. Disappears once every step is done. */
function FirstSteps({ approved, open }) {
    const mine = useAsync(() => api.myMeals(), []);
    const dishes = (mine.data || []).length;
    const alerts = typeof localStorage !== "undefined" && localStorage.getItem("stew.push") === "1";
    if (mine.loading && !mine.data) return null;
    const steps = [
        { done: approved, label: "Kitchen approved by STEW", hint: "We check every kitchen before students can see it." },
        { done: dishes > 0, label: "Add your first dish", hint: "Students can only order what is on your menu.", to: "/app/vendor/menu", cta: "Add a dish" },
        { done: open, label: "Open for orders", hint: "Use the Open for orders switch above when your pot is ready to take orders." },
        { done: alerts, label: "Turn on new-order alerts", hint: "Get a notification on this phone the moment a paid order lands.", to: "/app/vendor/settings", cta: "Turn on" },
    ];
    const left = steps.filter((s) => !s.done).length;
    if (!left) return null;
    return (
        <Card className="space-y-3" aria-labelledby="first-steps-title">
            <div>
                <h2 id="first-steps-title" className="font-extrabold">Get your kitchen ready</h2>
                <p className="text-xs text-ink-2">{left} step{left > 1 ? "s" : ""} left before students can order from you.</p>
            </div>
            <ol className="space-y-2">
                {steps.map((s) => (
                    <li key={s.label} className="flex items-start gap-3 rounded-xl bg-sunken p-3">
                        <CircleCheck aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${s.done ? "text-ok" : "text-ink-3"}`} />
                        <div className="min-w-0 flex-1">
                            <p className={`text-sm font-bold ${s.done ? "text-ink-3 line-through" : "text-ink"}`}>
                                {s.label}<span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                            </p>
                            {!s.done && <p className="text-xs text-ink-2">{s.hint}</p>}
                        </div>
                        {!s.done && s.to && approved && (
                            <Button to={s.to} size="sm" variant="outline">{s.cta}</Button>
                        )}
                    </li>
                ))}
            </ol>
        </Card>
    );
}

export function VDashboard() {
    const auth = useAuth();
    const toast = useToast();
    useFreshProfile(); // a just-approved kitchen must not show a stale cached "Closed"
    const [openOverride, setOpen] = useState(null);
    const open = openOverride ?? auth.user?.kitchenOpen !== false;
    const [loadError, setLoadError] = useState(null);
    const [queue, setQueue] = useState([]);
    const [ordersMeta, setOrdersMeta] = useState(null);
    const [ledgerData, setLedgerData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [openOrder, setOpenOrder] = useState(null);
    const [filter, setFilter] = useState("active");
    const [nowTick, setNowTick] = useState(() => getServerNowMs());
    const knownRef = useRef(null);
    const sells = auth.user?.sells || [];

    const handleCloseOrder = useCallback(() => setOpenOrder(null), []);

    const loadOrders = useCallback(async () => {
        try {
            const [raw, ledger] = await Promise.all([
                api.orders({ scope: "vendor" }),
                api.payouts().catch(() => null),
            ]);
            setLoadError(null);
            setOrdersMeta(raw?._pagination || null);
            if (ledger) setLedgerData(ledger);
            const vendorOrders = (raw || []).map(normalizeVendorOrder);

            // Detect new orders, new student messages, or collection confirmations
            if (knownRef.current) {
                vendorOrders.forEach((o) => {
                    const isCancelled = Boolean(o.cancelledAt || o.status === "cancelled");
                    const prev = knownRef.current.get(o.id);
                    if (!prev) {
                        if (isCancelled) {
                            toast(`Order ${o.code} was cancelled.`);
                        } else {
                            toast(`New order ${o.code} from ${o.customer}!`);
                        }
                    } else {
                        if (!prev.cancelledAt && prev.status !== "cancelled" && isCancelled) {
                            toast(`Order ${o.code} was cancelled.`);
                        }
                        const prevMsgs = prev.messages?.length || 0;
                        const curMsgs = o.messages?.length || 0;
                        if (curMsgs > prevMsgs) {
                            const lastMsg = o.messages[curMsgs - 1];
                            if (lastMsg?.from !== "vendor") {
                                toast(
                                    `New message from ${o.customer} (${o.code})`
                                );
                            }
                        }
                        if (
                            prev.stage !== "collected" &&
                            o.stage === "collected"
                        ) {
                            toast(
                                `Order ${o.code} collected! Payment released to you.`
                            );
                        }
                    }
                });
            }
            knownRef.current = new Map(vendorOrders.map((o) => [o.id, o]));

            // Keep queue stable if items haven't changed to prevent needless re-renders
            setQueue((prevQueue) => {
                if (prevQueue.length !== vendorOrders.length)
                    return vendorOrders;
                const changed = vendorOrders.some((o, i) => {
                    const p = prevQueue[i];
                    return (
                        !p ||
                        p.id !== o.id ||
                        p.status !== o.status ||
                        p.cancelledAt !== o.cancelledAt ||
                        p.stage !== o.stage ||
                        p.paid !== o.paid ||
                        p.payment?.status !== o.payment?.status ||
                        (p.messages?.length || 0) !==
                            (o.messages?.length || 0) ||
                        p.messages?.[p.messages.length - 1]?.text !==
                            o.messages?.[o.messages.length - 1]?.text
                    );
                });
                return changed ? vendorOrders : prevQueue;
            });

            // Keep openOrder stable while typing unless order content actually changed
            setOpenOrder((prev) => {
                if (!prev) return null;
                const updated = vendorOrders.find((x) => x.id === prev.id);
                if (!updated) return prev;
                const msgsChanged =
                    (prev.messages?.length || 0) !==
                        (updated.messages?.length || 0) ||
                    prev.messages?.[prev.messages.length - 1]?.text !==
                        updated.messages?.[updated.messages.length - 1]?.text;
                const stageChanged =
                    prev.stage !== updated.stage ||
                    prev.prepStage !== updated.prepStage ||
                    prev.status !== updated.status ||
                    prev.cancelledAt !== updated.cancelledAt;
                const paidChanged = prev.paid !== updated.paid || prev.payment?.status !== updated.payment?.status;
                const nowCancelled = Boolean(updated.cancelledAt || updated.status === "cancelled");
                const wasCancelled = Boolean(prev.cancelledAt || prev.status === "cancelled");
                if (nowCancelled && !wasCancelled) {
                    toast(`Order ${updated.code || updated.id} was cancelled.`);
                    return null;
                }
                if (msgsChanged || stageChanged || paidChanged) {
                    return updated;
                }
                return prev;
            });
        } catch (err) {
            // Keep the orders we already have, but say that they may be out of date.
            setLoadError(err);
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        loadOrders();
        const t = setInterval(() => {
            if (document.visibilityState !== "hidden") loadOrders();
        }, 6000);
        const tick = setInterval(() => {
            if (document.visibilityState !== "hidden") {
                setNowTick(getServerNowMs());
            }
        }, 30000);
        const onFocus = () => {
            if (!document.hidden) {
                setNowTick(getServerNowMs());
                loadOrders();
            }
        };
        window.addEventListener("focus", onFocus);
        document.addEventListener("visibilitychange", onFocus);
        return () => {
            clearInterval(t);
            clearInterval(tick);
            window.removeEventListener("focus", onFocus);
            document.removeEventListener("visibilitychange", onFocus);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional polling; loadOrders is stable via useCallback
    }, [loadOrders]);

    const isPendingApproval = Boolean(
        auth.user?.vendorId && auth.user?.vendorActive === false
    );

    const toggleOpen = async (nextOpen) => {
        if (isPendingApproval) return;
        setOpen(nextOpen);
        try {
            await auth.saveProfile({ open: nextOpen });
            toast(
                nextOpen
                    ? "Kitchen is open for orders"
                    : "Kitchen closed for new orders"
            );
        } catch (err) {
            setOpen(!nextOpen);
            toast(err.message, "bad");
        }
    };

    const decline = async (order) => {
        if (
            !window.confirm(
                `Decline and cancel order ${order.code}? Any paid funds will be refunded.`
            )
        )
            return;
        try {
            const updated = await api.cancelOrder(order.id);
            const norm = normalizeVendorOrder(updated);
            setQueue((q) => q.map((x) => (x.id === order.id ? norm : x)));
            setOpenOrder(null);
            toast(`Order ${order.code} cancelled and refunded`);
        } catch (err) {
            toast(err.message, "bad");
        }
    };

    const advance = async (order, stage) => {
        setBusyId(order.id);
        try {
            const res = await api.setPrepStage(order.id, stage);
            const norm = normalizeVendorOrder(res);
            setQueue((q) => q.map((o) => (o.id === order.id ? norm : o)));
            setOpenOrder((prev) =>
                prev && prev.id === order.id ? norm : prev
            );
            toast(
                `${order.code} → ${PREP_STAGES.find((s) => s.id === stage)?.label}`
            );
        } catch (err) {
            toast(err.message, "bad");
        } finally {
            setBusyId(null);
        }
    };

    const list = useMemo(() => {
        const withStage = queue.map((o) => ({
            prepStage: o.stage || "accepted",
            ...o,
        }));
        if (filter === "active")
            return withStage.filter(
                (o) =>
                    !o.cancelledAt &&
                    o.status !== "cancelled" &&
                    o.prepStage !== "collected"
            );
        if (filter === "ready")
            return withStage.filter(
                (o) =>
                    !o.cancelledAt &&
                    o.status !== "cancelled" &&
                    o.prepStage === "ready"
            );
        if (filter === "cancelled")
            return withStage.filter(
                (o) => Boolean(o.cancelledAt || o.status === "cancelled")
            );
        return withStage.filter(
            (o) => !o.cancelledAt && o.status !== "cancelled"
        );
    }, [queue, filter]);

    const weekTotal = Number(ledgerData?.weekTotal ?? 0) || 0;
    const newCount = Number(ledgerData?.newCount ?? 0) || 0;
    const readyCount = Number(ledgerData?.readyCount ?? 0) || 0;
    const inProgressCount = Number(ledgerData?.inProgressCount ?? 0) || 0;

    return (
        <div className="space-y-6">
            {isPendingApproval && (
                <Card
                    data-testid="vendor-pending-banner"
                    className="border-warn/40 bg-warn-soft p-4 text-sm font-medium text-warn"
                >
                    Your kitchen application is pending admin approval. Students
                    cannot see your kitchen yet and you cannot publish dishes
                    until an admin approves it.
                </Card>
            )}
            {ordersMeta?.truncated && (
                <TruncationNotice
                    pagination={ordersMeta}
                    shown={queue.length}
                    label="active/recent orders in live queue (KPI totals above reflect all orders)"
                />
            )}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold">
                        {auth.user?.kitchenName || "Your kitchen"}
                    </h1>
                    <p className="mt-1 text-sm text-ink-2">
                        {loadError && !queue.length
                            ? "We could not load your orders."
                            : newCount > 0
                              ? `${newCount} new order${newCount > 1 ? "s" : ""} to accept.`
                              : "You are up to date."}
                        {readyCount > 0
                            ? ` ${readyCount} waiting for pickup.`
                            : ""}
                    </p>
                    {sells.length > 0 && (
                        <p className="mt-1 text-xs text-ink-3">
                            You cook: {sells.join(" · ")}
                        </p>
                    )}
                </div>
                <div className="flex items-center gap-3">
                    <label className="flex items-center gap-3 text-sm font-semibold">
                        {isPendingApproval
                            ? "Pending approval"
                            : open
                              ? "Open for orders"
                              : "Closed"}
                        <Switch
                            checked={open && !isPendingApproval}
                            onChange={toggleOpen}
                            disabled={isPendingApproval}
                            label="Kitchen open"
                        />
                    </label>
                </div>
            </div>

            <FirstSteps
                approved={!isPendingApproval}
                open={open && !isPendingApproval}
            />

            <div className="grid grid-cols-3 gap-2 sm:gap-3">
                {[
                    ["In the pot", inProgressCount],
                    ["Ready for pickup", readyCount],
                    ["This week", money(weekTotal)],
                ].map(([l, v]) => (
                    <Card
                        key={l}
                        className="flex flex-col justify-between overflow-hidden !p-3 sm:!p-4"
                    >
                        <p className="text-xs font-semibold leading-tight text-ink-2">
                            {l}
                        </p>
                        <p className="num mt-1 whitespace-nowrap text-[0.8125rem] font-black leading-tight text-ink min-[400px]:text-lg sm:text-2xl">
                            {v}
                        </p>
                    </Card>
                ))}
            </div>

            <div role="group" aria-label="Order filters" className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {[
                    ["active", "In progress"],
                    ["ready", "Ready"],
                    ["all", "All"],
                    ["cancelled", "Cancelled"],
                ].map(([id, label]) => (
                    <Button
                        key={id}
                        size="sm"
                        variant={filter === id ? "primary" : "outline"}
                        aria-pressed={filter === id}
                        onClick={() => setFilter(id)}
                    >
                        {label}
                    </Button>
                ))}
            </div>

            {loadError && queue.length > 0 && (
                <p role="status" className="rounded-xl bg-warn-soft px-3 py-2 text-xs font-semibold text-warn">
                    Could not refresh your orders just now. What you see may be out of date.
                </p>
            )}
            {loadError && !queue.length && !loading ? (
                <ErrorState message="Could not load your orders." onRetry={() => loadOrders()} />
            ) : loading ? (
                <div role="status" aria-live="polite">
                    <span className="sr-only">Loading your kitchen orders…</span>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-hidden="true">
                        {[0, 1, 2, 3].map((i) => (
                            <OrderCardSkeleton key={i} />
                        ))}
                    </div>
                </div>
            ) : list.length ? (
                <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                    {list.map((o) => {
                        const stage = o.stage || "accepted";
                        const stageMeta = PREP_STAGES[stageIndex(stage)];
                        const isCancelled = Boolean(
                            o.cancelledAt || o.status === "cancelled"
                        );
                        const paySt = o.payment?.status;
                        return (
                            <li
                                key={o.id}
                                className="cv-auto flex flex-col justify-between rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <p className="num text-base font-black">
                                            {o.code}
                                        </p>
                                        <p className="text-sm text-ink-2">
                                            {o.customer}
                                        </p>
                                        {!isCancelled &&
                                            formatReceivedAgo(
                                                o.payment?.paidAt || o.paidAt,
                                                nowTick
                                            ) && (
                                                <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-sunken px-2.5 py-1 text-xs font-bold text-ink-2">
                                                    <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                                                    {formatReceivedAgo(
                                                        o.payment?.paidAt ||
                                                            o.paidAt,
                                                        nowTick
                                                    )}
                                                </p>
                                            )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {isCancelled ? (
                                            <>
                                                <Badge tone="bad">Cancelled</Badge>
                                                <Badge
                                                    tone={
                                                        paySt === "refund_pending"
                                                            ? "warn"
                                                            : "mute"
                                                    }
                                                >
                                                    {paySt === "refund_pending"
                                                        ? "Refund pending"
                                                        : "Refunded"}
                                                </Badge>
                                            </>
                                        ) : (
                                            <>
                                                {o.paid && (
                                                    <Badge tone="ok">Paid</Badge>
                                                )}
                                                <Badge tone={stageMeta.tone}>
                                                    {stageMeta.label}
                                                </Badge>
                                            </>
                                        )}
                                    </div>
                                </div>

                                <p className="mt-3 text-base font-extrabold leading-snug">{o.items}</p>
                                {!isCancelled && (
                                    <div
                                        role="img"
                                        aria-label={`Preparation stage: ${stageMeta.label}, step ${stageIndex(stage) + 1} of ${PREP_STAGES.length}`}
                                        className="mt-2 flex gap-1"
                                    >
                                        {PREP_STAGES.map((st, i) => (
                                            <span
                                                key={st.id}
                                                className={`h-1.5 flex-1 rounded-full ${i <= stageIndex(stage) ? "bg-ok" : "bg-line"}`}
                                            />
                                        ))}
                                    </div>
                                )}
                                {o.note && (
                                    <p className="mt-1 rounded-lg bg-warn-soft px-2 py-1 text-xs text-warn">
                                        Note: {o.note}
                                    </p>
                                )}
                                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
                                    <span className="num font-extrabold text-ink">
                                        {money(o.total)}
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
                                        {o.area}
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <Clock className="h-3.5 w-3.5" />
                                        Pickup {niceDay(o.pickupDay)}
                                        {o.pickupSlot ? ` · ${pickupSlotLabel(o.pickupSlot)}` : ""}
                                    </span>
                                </p>

                                {o.messages?.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setOpenOrder(o)}
                                        className="mt-2 flex w-full items-center gap-2 rounded-xl bg-sunken px-3 py-2 text-left text-xs text-ink-2 transition hover:bg-brand-soft"
                                    >
                                        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-brand-strong" />
                                        <span className="truncate">
                                            <strong className="font-semibold text-ink">
                                                {o.messages[
                                                    o.messages.length - 1
                                                ].from === "vendor"
                                                    ? "You: "
                                                    : `${o.customer}: `}
                                            </strong>
                                            {
                                                o.messages[
                                                    o.messages.length - 1
                                                ].text
                                            }
                                        </span>
                                    </button>
                                )}

                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    {o.messages?.length > 0 && (
                                        <Badge tone="brand">
                                            <MessageSquare className="h-3 w-3" />
                                            {o.messages.length} message
                                            {o.messages.length > 1 ? "s" : ""}
                                        </Badge>
                                    )}
                                    {!isCancelled &&
                                        o.paid &&
                                        stage !== "collected" && (
                                            <Badge tone="warn">
                                                <Wallet className="h-3 w-3" />
                                                STEW is holding{" "}
                                                {money(o.subtotal ?? o.total)}
                                            </Badge>
                                        )}
                                    {!isCancelled && stage === "collected" && (
                                        <Badge tone="ok">Released to you</Badge>
                                    )}
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setOpenOrder(o)}
                                    >
                                        {!isCancelled && stage === "ready"
                                            ? "Enter pickup code / Open"
                                            : "Open order"}
                                    </Button>
                                </div>
                                {!isCancelled && o.paid && stage !== "collected" && (
                                    <div className="mt-3">
                                        <HandoffCodeForm
                                            order={o}
                                            onVerified={(updated) => {
                                                const norm = updated
                                                    ? normalizeVendorOrder(
                                                          updated
                                                      )
                                                    : {
                                                          ...o,
                                                          stage: "collected",
                                                          prepStage:
                                                              "collected",
                                                      };
                                                setQueue((q) =>
                                                    q.map((x) =>
                                                        x.id === o.id ? norm : x
                                                    )
                                                );
                                                setOpenOrder((prev) =>
                                                    prev && prev.id === o.id
                                                        ? norm
                                                        : prev
                                                );
                                            }}
                                        />
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <EmptyState
                    icon={ChefHat}
                    title={
                        filter === "ready"
                            ? "Nothing waiting for pickup"
                            : "No orders in your pot yet"
                    }
                    text="When students place orders from your menu, they will appear here automatically."
                />
            )}

            <Modal
                open={!!openOrder}
                onClose={handleCloseOrder}
                title={openOrder ? `Order ${openOrder.code}` : ""}
            >
                {openOrder && (
                    <div className="space-y-5">
                        <div className="rounded-xl bg-sunken p-3 text-sm">
                            <p className="font-bold">{openOrder.customer}</p>
                            <p className="text-ink-2">{openOrder.items}</p>
                            <p className="mt-1 text-xs text-ink-3">
                                {openOrder.area} · pickup{" "}
                                {niceDay(openOrder.pickupDay)}
                                {openOrder.pickupSlot ? ` (${pickupSlotLabel(openOrder.pickupSlot)})` : ""} ·{" "}
                                <span className="num">
                                    {money(openOrder.total)}
                                </span>
                            </p>
                            {openOrder.note && (
                                <p className="mt-2 text-xs text-warn">
                                    Note: {openOrder.note}
                                </p>
                            )}
                        </div>
                        {openOrder.cancelledAt ||
                        openOrder.status === "cancelled" ? (
                            <div className="rounded-xl border border-bad/30 bg-bad-soft p-3 text-sm font-semibold text-bad">
                                Order cancelled (
                                {openOrder.payment?.status === "refund_pending"
                                    ? "Refund pending"
                                    : "Refunded"}
                                ). No preparation or handover needed.
                            </div>
                        ) : (
                            <>
                                <StageBar
                                    order={{
                                        prepStage:
                                            openOrder.stage || "accepted",
                                        prepAt: openOrder.prepAt,
                                    }}
                                    busy={busyId === openOrder.id}
                                    onAdvance={(stage) =>
                                        advance(openOrder, stage)
                                    }
                                />
                                {openOrder.paid &&
                                    (openOrder.stage || "accepted") !==
                                        "collected" && (
                                        <div className="space-y-2 rounded-xl bg-warn-soft p-3">
                                            <p className="text-sm font-semibold text-warn">
                                                <Wallet className="mr-1 inline h-4 w-4" />
                                                STEW is holding{" "}
                                                {money(
                                                    openOrder.subtotal ??
                                                        openOrder.total
                                                )}{" "}
                                                for this order.
                                            </p>
                                            <p className="text-xs text-warn">
                                                {(openOrder.stage ||
                                                    "accepted") === "ready"
                                                    ? "Your food is ready — once the student confirms they collected it, your money is released."
                                                    : "Money is released once the student confirms collection, after you mark the order ready."}
                                            </p>
                                            {(openOrder.stage === "ready" ||
                                                openOrder.collectionNudgedAt) && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={async () => {
                                                        try {
                                                            await api.nudgeCollection(
                                                                openOrder.id
                                                            );
                                                        } catch (err) {
                                                            toast(err.message, "bad");
                                                            return;
                                                        }
                                                        setQueue((q) =>
                                                            q.map((x) =>
                                                                x.id ===
                                                                openOrder.id
                                                                    ? {
                                                                          ...x,
                                                                          collectionNudgedAt:
                                                                              Date.now(),
                                                                      }
                                                                    : x
                                                            )
                                                        );
                                                        toast(
                                                            "Reminder sent to the student"
                                                        );
                                                    }}
                                                >
                                                    Remind the student to confirm
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                <HandoffCodeForm
                                    order={openOrder}
                                    onVerified={(updated) => {
                                        const norm = updated
                                            ? normalizeVendorOrder(updated)
                                            : {
                                                  ...openOrder,
                                                  stage: "collected",
                                                  prepStage: "collected",
                                              };
                                        setQueue((q) =>
                                            q.map((x) =>
                                                x.id === openOrder.id ? norm : x
                                            )
                                        );
                                        setOpenOrder(norm);
                                    }}
                                />
                                <OrderThread
                                    order={openOrder}
                                    from="vendor"
                                    onSent={(updated) => {
                                        if (updated) {
                                            const norm =
                                                normalizeVendorOrder(updated);
                                            setQueue((q) =>
                                                q.map((x) =>
                                                    x.id === openOrder.id
                                                        ? norm
                                                        : x
                                                )
                                            );
                                            setOpenOrder(norm);
                                        }
                                    }}
                                />
                                {(openOrder.stage || "accepted") !==
                                    "collected" && (
                                    <div className="pt-2 border-t border-line flex justify-end">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="text-bad hover:bg-bad-soft"
                                            onClick={() => decline(openOrder)}
                                        >
                                            Decline & refund order
                                        </Button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}
            </Modal>
        </div>
    );
}

/* ---------- Menu ---------- */
const tagList = (v) => (Array.isArray(v) ? v : v ? [v] : []);

function ItemForm({ onSave, item, submitting }) {
    const editing = !!item;
    const [image, setImage] = useState(item?.image || null);
    const [busy, setBusy] = useState(false);
    const {
        register,
        handleSubmit,
        setError,
        clearErrors,
        formState: { errors },
    } = useForm({
        defaultValues: {
            name: item?.name || "",
            price: item?.price || undefined,
            stock: item?.left ?? item?.stock ?? 10,
            cat: item?.cat || CATEGORIES[0],
            desc: item?.desc || "",
            allergens: item?.allergens || [],
            diet: item?.diet || [],
        },
    });

    const pickImage = async (e) => {
        try {
            const f = e.target.files?.[0];
            if (!f) return;
            clearErrors("root");
            setBusy(true);
            setImage(await fileToWideDataUrl(f, 640));
        } catch (err) {
            setError("root", { message: err.message });
        } finally {
            setBusy(false);
        }
    };

    return (
        <form
            onSubmit={handleSubmit((d) => onSave({ ...d, image: image || "" }))}
            noValidate
            className="space-y-3"
        >
            <Field
                label="Photo of the food"
                hint="This is what students see on your menu. A clear, well-lit photo sells better."
            >
                <div className="space-y-2">
                    {image ? (
                        <Food
                            meal={{ name: "Dish preview", image }}
                            frame="aspect-[16/10]"
                            className="rounded-xl"
                        />
                    ) : (
                        <div className="grid aspect-[16/10] w-full place-items-center rounded-xl border border-dashed border-line bg-sunken text-center text-xs text-ink-3">
                            No photo yet — students see a placeholder
                        </div>
                    )}
                    <input
                        type="file"
                        accept="image/*"
                        className={fileCls}
                        onChange={pickImage}
                        disabled={busy}
                    />
                    {busy && (
                        <p className="text-xs text-ink-3">
                            Preparing the photo…
                        </p>
                    )}
                    {image && (
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setImage(null)}
                        >
                            Remove photo
                        </Button>
                    )}
                </div>
            </Field>
            <Field label="Dish name" error={errors.name}>
                <Input
                    invalid={errors.name}
                    placeholder="e.g. Palm nut soup (abenkwan)"
                    {...register("name", { required: "Enter a name" })}
                />
            </Field>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Price per portion (GH¢)" error={errors.price}>
                    <Input
                        type="number"
                        min="1"
                        step="0.5"
                        invalid={errors.price}
                        {...register("price", {
                            required: "Enter a price",
                            valueAsNumber: true,
                            min: { value: 1, message: "Min GH¢ 1" },
                            validate: (v) =>
                                (!Number.isNaN(v) && v >= 1) ||
                                "Price cannot be negative (min GH¢ 1)",
                        })}
                    />
                </Field>
                <Field label="Portions available" error={errors.stock}>
                    <Input
                        type="number"
                        min="0"
                        step="1"
                        invalid={errors.stock}
                        {...register("stock", {
                            required: "Enter portions available",
                            valueAsNumber: true,
                            min: { value: 0, message: "Cannot be negative" },
                            validate: (v) =>
                                (!Number.isNaN(v) &&
                                    Number.isInteger(v) &&
                                    v >= 0) ||
                                "Enter 0 or more whole portions",
                        })}
                    />
                </Field>
            </div>
            <Field label="Kind of dish">
                <Select {...register("cat")}>
                    {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                    ))}
                </Select>
            </Field>
            <fieldset className="space-y-1">
                <legend className="text-sm font-semibold text-ink-2">Contains (allergens)</legend>
                <p className="text-xs text-ink-3">Tick everything this dish contains. Students use this to stay safe.</p>
                <div className="grid grid-cols-2 gap-x-2">
                    {ALLERGENS.map(([k, l]) => (
                        <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
                            <input type="checkbox" value={k} className="h-5 w-5 accent-brand" {...register("allergens")} />
                            {l}
                        </label>
                    ))}
                </div>
            </fieldset>
            <fieldset className="space-y-1">
                <legend className="text-sm font-semibold text-ink-2">Diet</legend>
                <div className="flex flex-wrap gap-x-4">
                    {DIETS.map(([k, l]) => (
                        <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
                            <input type="checkbox" value={k} className="h-5 w-5 accent-brand" {...register("diet")} />
                            {l}
                        </label>
                    ))}
                </div>
            </fieldset>
            <Field label="Description" error={errors.desc}>
                <Textarea
                    invalid={errors.desc}
                    placeholder="What is in the pot, how peppery it is, what it goes with."
                    {...register("desc", {
                        required: "Add a short description",
                        minLength: {
                            value: 10,
                            message: "A bit more detail please",
                        },
                    })}
                />
            </Field>
            {errors.root && (
                <p
                    role="alert"
                    className="rounded-lg bg-bad-soft p-3 text-sm font-medium text-bad"
                >
                    {errors.root.message}
                </p>
            )}
            <Button
                type="submit"
                className="w-full"
                loading={submitting}
                disabled={busy}
            >
                {editing ? "Save changes" : "Add dish"}
            </Button>
        </form>
    );
}

export function VMenu() {
    const toast = useToast();
    const auth = useAuth();
    const [dbItems, setDbItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [mealsMeta, setMealsMeta] = useState(null);
    const [askRemove, setAskRemove] = useState(null);
    const [menuError, setMenuError] = useState(null);
    const [removing, setRemoving] = useState(false);

    useEffect(() => {
        let active = true;
        const fetchMeals = () => {
            api.myMeals()
                .then((res) => {
                    if (active) {
                        setDbItems(res || []);
                        setMealsMeta(res?._pagination || null);
                        setMenuError(null);
                    }
                })
                .catch((err) => {
                    if (active) setMenuError(err);
                })
                .finally(() => {
                    if (active) setLoading(false);
                });
        };
        fetchMeals();
        // Dish photos travel inside this JSON, so no timer: refresh when the chef comes back to the tab.
        const onVisible = () => {
            if (document.visibilityState === "visible") fetchMeals();
        };
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("focus", onVisible);
        return () => {
            active = false;
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("focus", onVisible);
        };
    }, []);

    // Merge saved DB dishes with any dish names the vendor typed during setup that haven't been published yet
    const items = useMemo(() => {
        const existingNames = new Set(
            dbItems.map((m) => (m.name || "").trim().toLowerCase())
        );
        const drafts = (auth.user?.sells || [])
            .filter(
                (name) => name && !existingNames.has(name.trim().toLowerCase())
            )
            .map((name, i) => ({
                id: `draft-${i}`,
                name,
                price: 0,
                left: 0,
                desc: "",
                on: false,
                needsDetails: true,
                isDraft: true,
            }));
        return [...dbItems, ...drafts];
    }, [dbItems, auth.user?.sells]);

    const save = async (d) => {
        setSaving(true);
        try {
            const created = await api.createMeal({
                name: d.name,
                price: d.price,
                stock: d.stock,
                left: d.stock,
                cat: d.cat,
                desc: d.desc,
                image: d.image || "",
                allergens: tagList(d.allergens),
                diet: tagList(d.diet),
                on: true,
            });
            setDbItems((prev) => [created, ...prev]);
            setAdding(false);
            toast("Dish added to your menu");
        } catch (err) {
            toast(err.message, "bad");
        } finally {
            setSaving(false);
        }
    };

    const saveEdit = async (d) => {
        if (!editing) return;
        setSaving(true);
        try {
            if (editing.isDraft) {
                const created = await api.createMeal({
                    name: d.name,
                    price: d.price,
                    stock: d.stock,
                    left: d.stock,
                    cat: d.cat,
                    desc: d.desc,
                    image: d.image || "",
                    allergens: tagList(d.allergens),
                    diet: tagList(d.diet),
                    on: true,
                });
                setDbItems((prev) => [created, ...prev]);
                toast("Dish published to your menu");
            } else {
                // Only send stock when the chef actually changed it, so an edit made from a stale form
                // cannot overwrite portions that sold in the meantime.
                const origStock = editing.left ?? editing.stock ?? 10;
                const stockChanged = Number(d.stock) !== Number(origStock);
                const updated = await api.updateMeal(editing.id, {
                    name: d.name,
                    price: d.price,
                    ...(stockChanged ? { stock: d.stock, left: d.stock } : {}),
                    cat: d.cat,
                    desc: d.desc,
                    image: d.image || "",
                    allergens: tagList(d.allergens),
                    diet: tagList(d.diet),
                });
                setDbItems((prev) =>
                    prev.map((x) => (x.id === editing.id ? updated : x))
                );
                toast("Dish updated");
            }
            setEditing(null);
        } catch (err) {
            toast(err.message, "bad");
        } finally {
            setSaving(false);
        }
    };

    const toggleItemOn = async (m, v) => {
        if (m.isDraft) {
            setEditing(m);
            return;
        }
        try {
            const updated = await api.updateMeal(m.id, { on: v });
            setDbItems((prev) =>
                prev.map((x) => (x.id === m.id ? updated : x))
            );
        } catch (err) {
            toast(err.message, "bad");
        }
    };

    const removeItem = async (m) => {
        if (m.isDraft) return;
        setRemoving(true);
        try {
            await api.deleteMeal(m.id);
            setDbItems((prev) => prev.filter((x) => x.id !== m.id));
            toast("Dish removed");
        } catch (err) {
            toast(err.message, "bad");
        } finally {
            setRemoving(false);
            setAskRemove(null);
        }
    };

    const withoutPhoto = items.filter((m) => !m.image).length;

    const isPendingApproval = Boolean(
        auth.user?.vendorId && auth.user?.vendorActive === false
    );

    return (
        <div className="space-y-4">
            {isPendingApproval && (
                <Card
                    data-testid="vendor-pending-banner"
                    className="border-warn/40 bg-warn-soft p-4 text-sm font-medium text-warn"
                >
                    Your kitchen is pending admin approval. Dish publishing is
                    disabled until an admin activates your kitchen.
                </Card>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold">What you cook</h1>
                    <p className="mt-1 text-xs text-ink-3">
                        {items.length === 0
                            ? "Add your first dish so students can order from your pot."
                            : withoutPhoto > 0
                              ? `${withoutPhoto} dish${withoutPhoto === 1 ? "" : "es"} still need a photo`
                              : "Every dish has a photo"}
                    </p>
                </div>
                <Button
                    onClick={() => setAdding(true)}
                    disabled={isPendingApproval}
                >
                    Add dish
                </Button>
            </div>

            {menuError && !dbItems.length ? (
                <ErrorState message="Could not load your menu." onRetry={() => { setMenuError(null); setLoading(true); api.myMeals().then((r) => { setDbItems(r || []); setMealsMeta(r?._pagination || null); }).catch(setMenuError).finally(() => setLoading(false)); }} />
            ) : loading ? (
                <Card className="p-6 text-sm text-ink-3">
                    Loading your menu…
                </Card>
            ) : items.length ? (
                <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                    {items.map((m) => (
                        <li
                            key={m.id}
                            className="flex flex-wrap items-center gap-3 p-4"
                        >
                            {m.image ? (
                                <Food
                                    meal={m}
                                    frame="aspect-[4/3]"
                                    className="w-20 shrink-0 rounded-xl"
                                />
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setEditing(m)}
                                    aria-label={`Add a food photo for ${m.name}`}
                                    className="shrink-0 rounded-xl focus-visible:ring-2 focus-visible:ring-brand"
                                >
                                    <Food
                                        meal={m}
                                        frame="aspect-[4/3]"
                                        className="w-20 border border-dashed border-brand/50 bg-brand-soft"
                                        rounded="rounded-xl"
                                        label="Add photo"
                                    />
                                </button>
                            )}
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-bold">{m.name}</p>
                                <p className="text-xs text-ink-3">
                                    <Price v={m.price} /> · {m.left} portion
                                    {m.left === 1 ? "" : "s"} available
                                </p>
                                {m.needsDetails && (
                                    <p className="mt-1 text-[11px] font-semibold text-warn">
                                        Finish this dish: add price, description
                                        and photo to publish
                                    </p>
                                )}
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setEditing(m)}
                                    >
                                        {m.needsDetails
                                            ? "Finish dish"
                                            : "Edit"}
                                    </Button>
                                    {!m.isDraft && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="text-bad"
                                            onClick={() => setAskRemove(m)}
                                        >
                                            Remove
                                        </Button>
                                    )}
                                </div>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                                <Switch
                                    checked={!!m.on}
                                    onChange={(v) => toggleItemOn(m, v)}
                                    label={`${m.name} available`}
                                />
                                <span className="text-[10px] font-semibold text-ink-3">
                                    {m.on ? "Cooking" : "Off menu"}
                                </span>
                            </div>
                        </li>
                    ))}
                </ul>
            ) : (
                <EmptyState
                    icon={ChefHat}
                    title="Your menu is empty"
                    text="Add the dishes you cook so students on campus can order from your pot."
                    action={
                        <Button onClick={() => setAdding(true)}>
                            Add your first dish
                        </Button>
                    }
                />
            )}
            <TruncationNotice
                pagination={mealsMeta}
                shown={dbItems.length}
                label="menu dishes"
            />

            <Modal
                open={adding}
                onClose={() => setAdding(false)}
                title="Add a dish"
            >
                <ItemForm onSave={save} submitting={saving} />
            </Modal>
            <ConfirmDialog
                open={!!askRemove}
                onClose={() => setAskRemove(null)}
                onConfirm={() => askRemove && removeItem(askRemove)}
                title={`Remove ${askRemove?.name || "this dish"}?`}
                confirmLabel="Yes, remove dish"
                busy={removing}
            >
                <p className="text-sm text-ink-2">
                    It disappears from your menu and students can no longer order it.
                </p>
            </ConfirmDialog>
            <Modal
                open={!!editing}
                onClose={() => setEditing(null)}
                title={editing?.name}
            >
                {editing && (
                    <ItemForm
                        item={editing}
                        onSave={saveEdit}
                        submitting={saving}
                    />
                )}
            </Modal>
        </div>
    );
}

/* ---------- Earnings + escrow ledger ---------- */
const EMPTY_DAYS = [
    { d: "Mon", v: 0 },
    { d: "Tue", v: 0 },
    { d: "Wed", v: 0 },
    { d: "Thu", v: 0 },
    { d: "Fri", v: 0 },
    { d: "Sat", v: 0 },
    { d: "Sun", v: 0 },
];

export function VEarnings() {
    const ledger = useAsync(() => api.payouts(), []);
    useEffect(() => {
        const t = setInterval(() => {
            if (document.visibilityState !== "hidden") ledger.retry();
        }, 6000);
        return () => clearInterval(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- [ledger.retry] is a stable polling handle
    }, [ledger.retry]);
    const held = ledger.data?.held ?? 0;
    const released = ledger.data?.released ?? 0;

    const salesByDay =
        Array.isArray(ledger.data?.salesByDay) && ledger.data.salesByDay.length
            ? ledger.data.salesByDay
            : EMPTY_DAYS;

    const max = Math.max(0, ...salesByDay.map((s) => s.v));
    const total = Number(ledger.data?.weekTotal ?? 0) || 0;
    const bestDay = max > 0 ? salesByDay.find((s) => s.v === max)?.d : "—";

    if (ledger.error && !ledger.data)
        return (
            <div className="space-y-4">
                <h1 className="text-2xl font-extrabold">Earnings</h1>
                <ErrorState message="Could not load your earnings." onRetry={ledger.retry} />
            </div>
        );

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-extrabold">Earnings</h1>
                <p className="mt-1 text-sm text-ink-2">
                    You keep the full menu price. The{" "}
                    {Math.round(FEE_RATE * 100)}% STEW fee is added to the
                    student&apos;s total, not taken out of your payout.
                </p>
            </div>

            {ledger.loading && !ledger.data ? (
                <div className="grid gap-3 sm:grid-cols-2">
                    <Card className="border-brand/40 bg-brand-soft space-y-2">
                        <div className="h-4 w-36 animate-pulse rounded bg-brand/20" />
                        <div className="h-8 w-28 animate-pulse rounded bg-brand/20" />
                        <div className="h-3 w-48 animate-pulse rounded bg-brand/20" />
                    </Card>
                    <Card className="border-ok/40 bg-ok-soft space-y-2">
                        <div className="h-4 w-32 animate-pulse rounded bg-ok/20" />
                        <div className="h-8 w-28 animate-pulse rounded bg-ok/20" />
                        <div className="h-3 w-48 animate-pulse rounded bg-ok/20" />
                    </Card>
                </div>
            ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                    <Card className="border-brand/40 bg-brand-soft">
                        <p className="text-xs font-semibold text-brand-strong">
                            Waiting on collection
                        </p>
                        <p className="num mt-1 text-2xl font-extrabold">
                            {money(held)}
                        </p>
                        <p className="mt-1 text-xs text-ink-2">
                            {ledger.data?.heldCount || 0} order
                            {(ledger.data?.heldCount || 0) === 1 ? "" : "s"}{" "}
                            paid by students but not yet confirmed as collected.
                            STEW is holding this money for you.
                        </p>
                    </Card>
                    <Card className="border-ok/40 bg-ok-soft">
                        <p className="text-xs font-semibold text-ok">
                            Released to you
                        </p>
                        <p className="num mt-1 text-2xl font-extrabold">
                            {money(released)}
                        </p>
                        <p className="mt-1 text-xs text-ink-2">
                            {ledger.data?.releasedCount || 0} collected order
                            {(ledger.data?.releasedCount || 0) === 1 ? "" : "s"}{" "}
                            confirmed by the student. Released money is paid to your MoMo
                            number in the next payout.
                        </p>
                    </Card>
                </div>
            )}

            <Card className="space-y-1 text-sm">
                <p className="font-bold">How your money works</p>
                <p className="text-ink-2">
                    A student pays STEW, not you. We hold it while you cook.
                    When the student confirms they collected the food, we
                    release your share. This protects you too: it is why a
                    student cannot simply claim they never got the food after
                    you handed it over.
                </p>
                <p className="text-xs text-ink-3">
                    If a student has collected but not confirmed, nudge them
                    from the order — you can also contact STEW and we will chase
                    it. {ledger.data?.note}
                </p>
            </Card>

            <div className="grid gap-3 sm:grid-cols-3">
                <Card>
                    <p className="text-xs text-ink-3">This week</p>
                    <p className="num text-2xl font-extrabold">
                        {money(total)}
                    </p>
                </Card>
                <Card>
                    <p className="text-xs text-ink-3">Best day</p>
                    <p className="text-2xl font-extrabold">{bestDay}</p>
                </Card>
                <Card>
                    <p className="text-xs text-ink-3">Next payout</p>
                    <p className="text-2xl font-extrabold">
                        {held > 0 ? money(held) : "—"}
                    </p>
                </Card>
            </div>
            <Card>
                <h2 className="mb-4 font-bold">Sales by day (last 7 days)</h2>
                <div
                    className="flex h-48 items-end gap-1.5 sm:gap-3"
                    role="img"
                    aria-label={`Bar chart of sales by day. ${salesByDay.map((s) => `${s.d}: ${money(s.v)}`).join(", ")}`}
                >
                    {salesByDay.map((s) => (
                        <div
                            key={s.d}
                            className="flex h-full min-w-0 flex-1 flex-col items-center gap-1"
                        >
                            <span className="num hidden text-[11px] text-ink-3 sm:inline">
                                {s.v > 0 ? money(s.v) : "0"}
                            </span>
                            <div className="flex min-h-0 w-full flex-1 items-end">
                                <div
                                    className="w-full rounded-t-lg bg-brand transition-all"
                                    style={{
                                        height:
                                            max > 0
                                                ? `${Math.max(4, (s.v / max) * 100)}%`
                                                : "4px",
                                    }}
                                />
                            </div>
                            <span className="text-xs font-semibold text-ink-2">
                                {s.d}
                            </span>
                        </div>
                    ))}
                </div>
            </Card>
        </div>
    );
}

/* ---------- Kitchen profile ---------- */
export function VKitchen() {
    const toast = useToast();
    const auth = useAuth();
    const [logo, setLogo] = useState(auth.user?.logo || null);
    const [busy, setBusy] = useState(false);
    const fresh = useFreshProfile();
    const {
        register,
        handleSubmit,
        watch,
        setError,
        clearErrors,
        reset,
        formState: { errors, isSubmitting },
    } = useForm({
        defaultValues: {
            kitchen: auth.user?.kitchenName || "",
            sells: (auth.user?.sells || []).join(", "),
            hall: auth.user?.area || auth.user?.hall || CAMPUS.areas[0],
            bio: auth.user?.bio || "",
            prep: auth.user?.prep || 6,
            payout: auth.user?.payout || "",
            cutoffDays: auth.user?.cutoffDays ?? "",
            cutoffTime: auth.user?.cutoffTime || "18:00",
        },
    });
    const kitchenName = watch("kitchen") || "";
    const cutoffDays = watch("cutoffDays");
    const freshUser = fresh.user;
    useEffect(() => {
        if (!freshUser) return;
        reset({
            kitchen: freshUser.kitchenName || "",
            sells: (freshUser.sells || []).join(", "),
            hall: freshUser.area || freshUser.hall || CAMPUS.areas[0],
            bio: freshUser.bio || "",
            prep: freshUser.prep || 6,
            payout: freshUser.payout || "",
            cutoffDays: freshUser.cutoffDays ?? "",
            cutoffTime: freshUser.cutoffTime || "18:00",
        });
        setLogo(freshUser.logo || null);
    }, [freshUser, reset]);
    const [photos, setPhotosRaw] = useState(() => auth.user?.kitchenPhotos || []);
    const [photosDirty, setPhotosDirty] = useState(false);
    // Only a chef's own edit marks the photos dirty; the server copy fills the list when it arrives.
    const setPhotos = (fn) => { setPhotosDirty(true); setPhotosRaw(fn); };
    const serverPhotos = auth.user?.kitchenPhotos;
    useEffect(() => {
        if (!photosDirty && Array.isArray(serverPhotos)) setPhotosRaw(serverPhotos);
    }, [serverPhotos, photosDirty]);
    const addPhoto = async (e) => {
        try {
            clearErrors("root");
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            const url = await fileToWideDataUrl(f, 640);
            setPhotos((p) => [...p, url].slice(0, 4));
        } catch (err) {
            setError("root", { message: err.message });
        } finally {
            setBusy(false);
        }
    };

    const pickLogo = async (e) => {
        try {
            const f = e.target.files?.[0];
            if (!f) return;
            clearErrors("root");
            setBusy(true);
            setLogo(await fileToSquareDataUrl(f, 256));
        } catch (err) {
            setError("root", { message: err.message });
        } finally {
            setBusy(false);
        }
    };

    const save = async (d) => {
        try {
            await auth.saveProfile({
                kitchenName: d.kitchen,
                sells: toList(d.sells),
                hall: d.hall,
                area: d.hall,
                bio: d.bio,
                prep: d.prep,
                logo: logo || "",
                cutoffDays: d.cutoffDays === "" ? null : Number(d.cutoffDays),
                cutoffTime: d.cutoffTime || "18:00",
                ...(photosDirty ? { kitchenPhotos: photos } : {}),
            });
            setPhotosDirty(false);
            toast("Kitchen profile saved");
        } catch (err) {
            setError("root", { message: err.message });
        }
    };

    return (
        <form
            onSubmit={handleSubmit(save)}
            noValidate
            className="max-w-lg space-y-5"
        >
            <div>
                <h1 className="text-2xl font-extrabold">Kitchen profile</h1>
                <p className="mt-1 text-sm text-ink-2">
                    This is what students see when they open your kitchen.
                </p>
            </div>

            <Card className="space-y-4">
                <div className="flex items-center gap-4">
                    <KitchenLogo
                        vendor={{
                            name: kitchenName || auth.user?.kitchenName,
                            logo,
                        }}
                        size="h-20 w-20"
                        className="rounded-2xl"
                        text="text-2xl"
                    />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">Kitchen logo</p>
                        <p className="text-xs text-ink-3">
                            Add a photo of your kitchen or your own logo.
                            Without one we show your kitchen initials.
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                            <input
                                type="file"
                                accept="image/*"
                                aria-label="Kitchen logo photo"
                                className={fileCls}
                                onChange={pickLogo}
                                disabled={busy || !fresh.loaded}
                            />
                            {logo && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setLogo(null)}
                                    disabled={!fresh.loaded}
                                >
                                    Remove logo
                                </Button>
                            )}
                        </div>
                    </div>
                </div>

                <Field label="Kitchen name" error={errors.kitchen}>
                    <Input
                        invalid={errors.kitchen}
                        {...register("kitchen", {
                            required: "Enter a kitchen name",
                            minLength: { value: 3, message: "Too short" },
                        })}
                    />
                </Field>
                <Field
                    label="What do you cook?"
                    error={errors.sells}
                    hint="Your own dishes, separated by commas"
                >
                    <Input
                        invalid={errors.sells}
                        placeholder="Palm nut soup, Groundnut soup, Fufu"
                        {...register("sells", {
                            validate: (v) =>
                                toList(v).length > 0 || "Add at least one dish",
                        })}
                    />
                </Field>
                <Field
                    label="About your pot"
                    error={errors.bio}
                    hint="Shown on your kitchen page"
                >
                    <Textarea
                        invalid={errors.bio}
                        maxLength={240}
                        placeholder="One pot of soup a week. Palm nut, groundnut and light soup, cooked slow."
                        {...register("bio", {
                            maxLength: {
                                value: 240,
                                message: "Max 240 characters",
                            },
                        })}
                    />
                </Field>
                <Field label="Where do you cook from?">
                    <Select {...register("hall")}>
                        {CAMPUS.areas.map((h) => (
                            <option key={h}>{h}</option>
                        ))}
                    </Select>
                </Field>
                <Field
                    label="Days you need to cook a batch"
                    error={errors.prep}
                    hint="Roughly how long a pot takes you"
                >
                    <Input
                        type="number"
                        invalid={errors.prep}
                        {...register("prep", {
                            valueAsNumber: true,
                            min: { value: 1, message: "Min 1" },
                            max: { value: 30, message: "Max 30" },
                        })}
                    />
                </Field>
            </Card>

            <Card className="space-y-4">
                <div>
                    <h2 className="font-bold">Order cut-off</h2>
                    <p className="text-xs text-ink-2">Stop new orders for a pickup day ahead of time, so you can shop and cook for a known number of pots.</p>
                </div>
                <Field label="Close orders">
                    <Select {...register("cutoffDays")}>
                        <option value="">No cut-off (orders close 2 days before, as now)</option>
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>{n} day{n > 1 ? "s" : ""} before pickup</option>
                        ))}
                    </Select>
                </Field>
                {cutoffDays !== "" && cutoffDays !== null && cutoffDays !== undefined && (
                    <Field label="At" hint="Ghana time">
                        <Input type="time" {...register("cutoffTime", { required: "Choose a time" })} />
                    </Field>
                )}
            </Card>

            <Card className="space-y-3">
                <div>
                    <h2 className="font-bold">Kitchen photos</h2>
                    <p className="text-xs text-ink-2">Up to 4 photos of your cooking space and pots, shown on your kitchen page. No people's faces or ID cards, please.</p>
                </div>
                {photos.length > 0 && (
                    <ul className="grid grid-cols-2 gap-2">
                        {photos.map((p, i) => (
                            <li key={i} className="relative">
                                <img src={p} alt={`Kitchen photo ${i + 1}`} width="320" height="240" className="aspect-[4/3] w-full rounded-xl object-cover" />
                                <Button type="button" size="sm" variant="outline" className="absolute right-1.5 top-1.5" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} aria-label={`Remove kitchen photo ${i + 1}`} disabled={!fresh.loaded}>
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
                {photos.length < 4 && (
                    <input type="file" accept="image/*" aria-label="Add a kitchen photo" className={fileCls} onChange={addPhoto} disabled={busy || !fresh.loaded} />
                )}
            </Card>

            {errors.root && (
                <p
                    role="alert"
                    className="rounded-lg bg-bad-soft p-3 text-sm font-medium text-bad"
                >
                    {errors.root.message}
                </p>
            )}
            {fresh.error && (
                <p role="alert" className="rounded-lg bg-warn-soft p-3 text-sm font-medium text-warn">
                    We could not load your saved kitchen details, so saving is switched off to protect them.{" "}
                    <button type="button" className="font-bold underline" onClick={fresh.reload}>
                        Try again
                    </button>
                </p>
            )}
            <Button type="submit" loading={isSubmitting} disabled={!fresh.loaded}>
                Save kitchen profile
            </Button>
        </form>
    );
}

/* ---------- Settings ---------- */
export function VSettings() {
    const toast = useToast();
    const auth = useAuth();
    const nav = useNavigate();
    const [askDelete, setAskDelete] = useState(false);
    const [askLogout, setAskLogout] = useState(false);
    const fresh = useFreshProfile();
    const {
        register,
        handleSubmit,
        setError,
        reset,
        formState: { errors, isSubmitting },
    } = useForm({ defaultValues: { payout: auth.user?.payout || "" } });
    const freshPayout = fresh.user?.payout;
    useEffect(() => {
        if (fresh.user) reset({ payout: freshPayout || "" });
    }, [fresh.user, freshPayout, reset]);

    const handleLogout = () => {
        setAskLogout(false);
        auth.logout();
        nav("/app/login");
    };

    const handleDelete = async () => {
        setAskDelete(false);
        try {
            await auth.deleteAccount();
        } catch (err) {
            toast(err.message || "Could not delete your account. Please try again.", "bad");
            return;
        }
        toast("Your kitchen account has been deleted");
        nav("/app/signup");
    };

    return (
        <div className="max-w-lg space-y-6">
            <form
                onSubmit={handleSubmit(async (d) => {
                    try {
                        await auth.saveProfile({ payout: d.payout });
                        toast("Settings saved");
                    } catch (err) {
                        setError("payout", { message: err.message });
                    }
                })}
                noValidate
                className="space-y-5"
            >
                <div>
                    <h1 className="text-2xl font-extrabold">Settings</h1>
                    <p className="mt-1 text-sm text-ink-2">
                        Payouts and alerts. Your public kitchen profile lives
                        under Kitchen.
                    </p>
                </div>
                <Card className="space-y-4">
                    <Field
                        label="Payout MoMo number"
                        error={errors.payout}
                        hint={`Where we send your earnings. You keep the full menu price; the ${Math.round(FEE_RATE * 100)}% STEW fee is added to the student's total.`}
                    >
                        <Input
                            type="tel"
                            invalid={errors.payout}
                            {...register("payout", {
                                required: "Required",
                                setValueAs: (v) => v.replace(/\s/g, ""),
                                pattern: {
                                    value: CAMPUS.phoneRe,
                                    message:
                                        "Enter a valid Ghana mobile number",
                                },
                            })}
                        />
                    </Field>
                    <PushSwitch
                        title="New order notifications"
                        text="Get told the moment a paid order lands, and on pickup day."
                    />
                </Card>
                {fresh.error && (
                    <p role="alert" className="rounded-lg bg-warn-soft p-3 text-sm font-medium text-warn">
                        We could not load your saved payout number, so saving is switched off.{" "}
                        <button type="button" className="font-bold underline" onClick={fresh.reload}>
                            Try again
                        </button>
                    </p>
                )}
                <Button type="submit" loading={isSubmitting} disabled={!fresh.loaded}>
                    Save changes
                </Button>
            </form>

            <div className="pt-2">
                <Button
                    type="button"
                    variant="outline"
                    className="w-full flex items-center justify-center gap-2"
                    onClick={() => setAskLogout(true)}
                >
                    <LogOut className="h-4 w-4" />
                    <span>Log out of kitchen</span>
                </Button>
            </div>

            <Card className="border-bad/30 bg-bad-soft/20 p-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-bad">
                    Danger zone
                </p>
                <p className="text-xs text-ink-2">
                    Permanently close your kitchen and delete your vendor
                    account and menu listings.
                </p>
                <Button
                    variant="danger"
                    size="sm"
                    className="mt-1"
                    onClick={() => setAskDelete(true)}
                >
                    <Trash2 className="h-4 w-4" />
                    Delete kitchen account
                </Button>
            </Card>

            <ConfirmDialog
                open={askLogout}
                onClose={() => setAskLogout(false)}
                onConfirm={handleLogout}
                title="Log out of your kitchen?"
                confirmLabel="Yes, log out"
            >
                <p className="text-sm text-ink-2">
                    You will stop receiving new orders on this device until you
                    log back in.
                </p>
            </ConfirmDialog>

            <ConfirmDialog
                open={askDelete}
                onClose={() => setAskDelete(false)}
                onConfirm={handleDelete}
                title="Delete your kitchen account?"
                confirmLabel="Yes, delete my kitchen"
            >
                <p className="text-sm text-ink-2">
                    This will permanently close your kitchen, remove your active
                    dishes, and delete your vendor account from STEW. This
                    action cannot be undone.
                </p>
            </ConfirmDialog>
        </div>
    );
}

