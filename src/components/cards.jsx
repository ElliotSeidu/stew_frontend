import { useEffect, useRef, useState } from "react";
import WaitlistButton from "./WaitlistButton";
import { tagLabel } from "../lib/tags";
import { Link } from "react-router-dom";
import {
    ChevronLeft,
    Clock,
    Flame,
    Heart,
    MapPin,
    Share2,
    ThumbsUp,
} from "lucide-react";
import {
    Badge,
    Button,
    Food,
    Input,
    KitchenLogo,
    Modal,
    Price,
    Qty,
    Verified,
} from "./ui";
import { useCart, useFavs, useToast } from "../context/Providers";
import { track } from "../lib/analytics";
import { cx, money } from "../lib/utils";

export function MealDetailModal({ meal, open, onClose, onAdd }) {
    const [qty, setQty] = useState(1);
    const [note, setNote] = useState("");
    const { isFav, toggle } = useFavs();
    const toast = useToast();
    const sheetRef = useRef(null);

    // Focus management of a real modal: move focus in, keep Tab inside, give focus back on close.
    useEffect(() => {
        if (!open) return;
        const opener = document.activeElement;
        const sheet = sheetRef.current;
        sheet?.focus();
        const onTab = (e) => {
            if (e.key !== "Tab" || !sheet) return;
            const items = [...sheet.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
            if (!items.length) return;
            const first = items[0];
            const last = items[items.length - 1];
            if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener("keydown", onTab);
        return () => {
            document.removeEventListener("keydown", onTab);
            if (opener && document.contains(opener)) opener.focus?.();
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", onKey);
        const prevBody = document.body.style.overflow;
        const prevHtml = document.documentElement.style.overflow;
        document.body.style.overflow = "hidden";
        document.documentElement.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = prevBody;
            document.documentElement.style.overflow = prevHtml;
        };
    }, [open, onClose]);

    if (!meal || !open) return null;
    const key = "m:" + meal.id;
    const out = meal.left === 0;
    const closed = !meal.open;

    const share = () => {
        if (navigator.share) {
            navigator
                .share({
                    title: meal.name,
                    text: `Check out ${meal.name} on STEW`,
                    url: window.location.href,
                })
                .catch(() => {});
        } else {
            navigator.clipboard?.writeText(window.location.href);
            toast("Link copied to clipboard");
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs overscroll-contain sm:items-center sm:p-4"
            style={{ touchAction: "none" }}
            onMouseDown={(e) => e.target === e.currentTarget && onClose()}
            onTouchMove={(e) => e.target === e.currentTarget && e.preventDefault()}
        >
            <div
                ref={sheetRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={meal.name}
                style={{ touchAction: "pan-y" }}
                className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden outline-none rounded-t-[2.5rem] border border-line/80 bg-surface shadow-2xl overscroll-contain sm:rounded-[2.5rem]"
            >
                {/* Top bar matching Screen 3 in insp.webp */}
                <div className="flex items-center justify-between px-6 pt-5 pb-3">
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Back"
                        className="grid h-10 w-10 place-items-center rounded-full bg-sunken text-ink transition hover:bg-line active:scale-95"
                    >
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <span className="text-base font-extrabold text-ink">
                        Details
                    </span>
                    <button
                        type="button"
                        onClick={share}
                        aria-label="Share"
                        className="grid h-10 w-10 place-items-center rounded-full bg-sunken text-ink transition hover:bg-line active:scale-95"
                    >
                        <Share2 className="h-4 w-4" />
                    </button>
                </div>

                {/* Scrollable details */}
                <div className="flex-1 overflow-y-auto px-6 py-2 space-y-4">
                    {/* Large Hero Card for Food */}
                    <div className="relative overflow-hidden rounded-3xl bg-sunken aspect-[16/11] border border-line/60">
                        <Food
                            meal={meal}
                            frame=""
                            className="h-full w-full object-cover"
                        />
                        {meal.left > 0 && meal.left <= 5 && (
                            <Badge
                                tone="warn"
                                className="absolute left-3 top-3"
                            >
                                {meal.left} left
                            </Badge>
                        )}
                        {out && (
                            <Badge tone="bad" className="absolute left-3 top-3">
                                Sold out
                            </Badge>
                        )}
                    </div>

                    {/* Title & Price Row */}
                    <div className="flex items-start justify-between gap-3 pt-1">
                        <div className="min-w-0">
                            <h2 className="text-2xl font-black text-ink">
                                {meal.name}
                            </h2>
                            <p className="mt-1 text-sm font-bold text-ink-2">
                                From:{" "}
                                <span className="text-brand-strong">
                                    {money(meal.price)}
                                </span>
                            </p>
                            <Link
                                to={`/app/vendors/${meal.vendorId}`}
                                className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-3 hover:text-brand-strong hover:underline"
                            >
                                <MapPin className="h-3.5 w-3.5" />
                                <span>
                                    {meal.vendorName} · {meal.hall}
                                </span>
                            </Link>
                        </div>
                        <button
                            type="button"
                            onClick={() => toggle(key)}
                            aria-label={
                                isFav(key) ? "Remove favorite" : "Add favorite"
                            }
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sunken shadow-xs transition hover:bg-line active:scale-95"
                        >
                            <Heart
                                className={cx(
                                    "h-5 w-5",
                                    isFav(key)
                                        ? "fill-bad text-bad"
                                        : "text-ink-3"
                                )}
                            />
                        </button>
                    </div>

                    {/* Stats Row */}
                    <div className="flex items-center justify-around rounded-2xl bg-sunken/80 px-4 py-3 text-xs font-bold text-ink-2">
                        <span className="flex items-center gap-1.5 text-ink">
                            <ThumbsUp className="h-3.5 w-3.5 text-brand-strong" />
                            <span>
                                {Number(meal.rating) > 0 &&
                                (meal.reviews === undefined ||
                                    Number(meal.reviews) > 0)
                                    ? meal.rating
                                    : "No ratings yet"}
                            </span>
                        </span>
                        <span className="h-4 w-px bg-line" />
                        <span className="flex items-center gap-1">
                            <Clock className="h-4 w-4 text-brand-strong" />
                            <span>Weekly batch</span>
                        </span>
                        <span className="h-4 w-px bg-line" />
                        <span className="flex items-center gap-1">
                            <Flame className="h-4 w-4 text-warn" />
                            <span>{meal.portion || "~380 kcal"}</span>
                        </span>
                    </div>

                    {/* Description */}
                    <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-3">
                            Description
                        </h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
                            {meal.desc ||
                                "Authentic homemade Ghanaian pot prepared fresh for weekly batch pickup."}
                        </p>
                    </div>

                    {(meal.allergens?.length > 0 || meal.diet?.length > 0) && (
                        <div className="space-y-2">
                            {meal.allergens?.length > 0 && (
                                <p className="rounded-xl bg-warn-soft px-3 py-2 text-xs font-semibold text-warn">
                                    Contains: {meal.allergens.map(tagLabel).join(", ")}
                                </p>
                            )}
                            {meal.diet?.length > 0 && (
                                <p className="flex flex-wrap gap-1.5" aria-label="Diet">
                                    {meal.diet.map((d) => (
                                        <Badge key={d} tone="ok">{tagLabel(d)}</Badge>
                                    ))}
                                </p>
                            )}
                            <p className="text-[11px] text-ink-3">Declared by the kitchen. Ask the chef in the order chat if you have a serious allergy.</p>
                        </div>
                    )}
                    {!(meal.allergens?.length > 0) && (
                        <p data-testid="no-allergens-listed" className="rounded-xl bg-sunken px-3 py-2 text-xs font-semibold text-ink-2">
                            No allergens listed by the kitchen. Ask the chef in the order chat if you have an allergy.
                        </p>
                    )}
                    {out && !closed && <WaitlistButton mealId={meal.id} />}

                    {/* Special notes */}
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-ink-3">
                            Special instructions (optional)
                            <Input
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                maxLength={80}
                                placeholder="e.g. Less pepper, no wele, etc."
                                className="mt-1.5 text-xs"
                            />
                        </label>
                    </div>
                </div>

                {/* Bottom bar matching Screen 3 in insp.webp */}
                <div className="flex items-center gap-3 border-t border-line/80 bg-surface px-6 py-4">
                    <Qty
                        value={qty}
                        onChange={setQty}
                        min={1}
                        max={meal.left ?? Infinity}
                    />
                    <Button
                        size="lg"
                        className="flex-1 text-sm font-extrabold"
                        disabled={out || closed}
                        onClick={() => onAdd(meal, qty, note)}
                    >
                        {closed
                            ? "Kitchen Closed"
                            : out
                              ? "Sold Out"
                              : `Add to Tray · ${money(meal.price * qty)}`}
                    </Button>
                </div>
            </div>
        </div>
    );
}

export function MealCard({ meal, onAdd, onOpenDetail, className = "" }) {
    const { isFav, toggle } = useFavs();
    const key = "m:" + meal.id;
    const out = meal.left === 0;
    const closed = !meal.open;
    const open = () => onOpenDetail && onOpenDetail(meal);

    return (
        <article
            onClick={open}
            className={cx(
                "cv-auto group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xs transition-shadow duration-200 hover:shadow-md",
                className
            )}
        >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-sunken">
                <Food
                    meal={meal}
                    frame=""
                    className="h-full w-full object-cover"
                />
                <button
                    type="button"
                    aria-pressed={isFav(key)}
                    aria-label={
                        isFav(key)
                            ? "Remove from favorites"
                            : "Add to favorites"
                    }
                    onClick={(e) => {
                        e.stopPropagation();
                        toggle(key);
                    }}
                    className="absolute right-1.5 top-1.5 z-10 grid h-11 w-11 place-items-center"
                >
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-surface/90 shadow-xs">
                        <Heart
                            aria-hidden="true"
                            className={cx(
                                "h-4 w-4",
                                isFav(key) ? "fill-bad text-bad" : "text-ink-2"
                            )}
                        />
                    </span>
                </button>
                {meal.left > 0 && meal.left <= 5 && (
                    <Badge tone="warn" className="absolute bottom-2 left-2">
                        Only {meal.left} left
                    </Badge>
                )}
                {out && (
                    <Badge tone="bad" className="absolute bottom-2 left-2">
                        Sold out
                    </Badge>
                )}
            </div>

            <div className="flex flex-1 flex-col gap-1 p-3">
                <h3 className="text-[15px] font-extrabold leading-snug text-ink">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            open();
                        }}
                        className="line-clamp-2 text-left after:absolute after:inset-0 after:content-['']"
                    >
                        {meal.name}
                    </button>
                </h3>
                <p className="flex items-center justify-between gap-2 text-xs font-medium text-ink-2">
                    <span className="truncate">{meal.vendorName}</span>
                    {Number(meal.rating) > 0 &&
                    (meal.reviews === undefined || Number(meal.reviews) > 0) ? (
                        <span className="flex shrink-0 items-center gap-1 font-bold text-ink">
                            <ThumbsUp
                                aria-hidden="true"
                                className="h-3.5 w-3.5 text-brand-strong"
                            />
                            <span>
                                {meal.rating}
                                <span className="sr-only"> out of 5</span>
                            </span>
                        </span>
                    ) : (
                        <span className="shrink-0 text-ink-3">New</span>
                    )}
                </p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pt-2">
                    <Price
                        v={meal.price}
                        className="whitespace-nowrap text-base font-black text-accent"
                    />
                    <Button
                        size="sm"
                        className="relative z-10 shrink-0"
                        disabled={out || closed}
                        aria-label={
                            closed || out
                                ? undefined
                                : `Add ${meal.name} to tray`
                        }
                        onClick={(e) => {
                            e.stopPropagation();
                            onAdd(meal);
                        }}
                    >
                        {closed ? "Closed" : out ? "Out" : "Add"}
                    </Button>
                </div>
            </div>
        </article>
    );
}

export function VendorCard({ vendor }) {
    const { isFav, toggle } = useFavs();
    return (
        <div className="relative rounded-3xl border border-line/70 bg-surface/90 p-4 shadow-xs transition-all hover:border-brand/40 hover:bg-surface hover:shadow-md group">
            <Link
                to={`/app/vendors/${vendor.id}`}
                className="flex items-center gap-3.5"
            >
                <KitchenLogo
                    vendor={vendor}
                    size="h-14 w-14"
                    className="rounded-2xl shadow-xs transition-transform group-hover:scale-105"
                />
                <span className="min-w-0 flex-1">
                    <span className="block truncate font-extrabold text-sm sm:text-base text-ink group-hover:text-brand-strong transition-colors">
                        {vendor.name}
                    </span>
                    <span className="flex items-center gap-1 text-xs font-semibold text-ink-2">
                        <MapPin className="h-3 w-3 text-brand-strong" />
                        {vendor.hall}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                        {Number(vendor.reviews) > 0 &&
                        Number(vendor.rating) > 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-brand-strong">
                                <ThumbsUp className="h-3 w-3" />
                                {vendor.rating}
                            </span>
                        ) : (
                            <span className="text-xs font-semibold text-ink-3">
                                No ratings yet
                            </span>
                        )}
                        <Badge tone={vendor.open ? "ok" : "mute"}>
                            {vendor.open ? "Cooking now" : "Closed"}
                        </Badge>
                    </span>
                </span>
            </Link>
            <button
                type="button"
                aria-pressed={isFav("v:" + vendor.id)}
                aria-label="Favorite kitchen"
                onClick={() => toggle("v:" + vendor.id)}
                className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-surface shadow-xs transition hover:scale-105 active:scale-95"
            >
                <Heart
                    className={cx(
                        "h-4 w-4",
                        isFav("v:" + vendor.id)
                            ? "fill-bad text-bad"
                            : "text-ink-3"
                    )}
                />
            </button>
        </div>
    );
}

export function MealCardSkeleton({ className = "" }) {
    return (
        <div
            aria-hidden="true"
            className={cx(
                "flex flex-col overflow-hidden rounded-2xl border border-line bg-surface",
                className
            )}
        >
            <div className="skeleton aspect-[4/3] w-full rounded-none" />
            <div className="space-y-2 p-3">
                <div className="skeleton h-4 w-3/4" />
                <div className="skeleton h-3 w-1/2" />
                <div className="flex items-center justify-between pt-2">
                    <div className="skeleton h-5 w-16" />
                    <div className="skeleton h-9 w-14 rounded-full" />
                </div>
            </div>
        </div>
    );
}

export function VendorCardSkeleton({ className = "" }) {
    return (
        <div
            className={cx(
                "flex items-center gap-3.5 rounded-3xl border border-line/70 bg-surface p-4 shadow-xs",
                className
            )}
        >
            <div className="h-14 w-14 shrink-0 animate-pulse rounded-2xl bg-sunken" />
            <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-3/4 animate-pulse rounded bg-sunken" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-sunken" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-sunken" />
            </div>
        </div>
    );
}

export function OrderCardSkeleton({ className = "" }) {
    return (
        <div
            aria-hidden="true"
            className={cx(
                "space-y-3 rounded-2xl border border-line bg-surface p-4 sm:p-5",
                className
            )}
        >
            <div className="flex items-center justify-between gap-2">
                <div className="skeleton h-5 w-24" />
                <div className="skeleton h-6 w-20 rounded-full" />
            </div>
            <div className="skeleton h-4 w-2/3" />
            <div className="skeleton h-6 w-28 rounded-full" />
            <div className="skeleton h-5 w-4/5" />
            <div className="skeleton h-11 w-full rounded-xl" />
        </div>
    );
}

export { Verified };

// Add-to-tray with the "one kitchen per tray" conflict dialog and meal detail modal
export function useTray() {
    const cart = useCart();
    const toast = useToast();
    const [pending, setPending] = useState(null);
    const [detailMeal, setDetailMeal] = useState(null);

    const add = (meal, qty = 1, note = "") => {
        const res = cart.add(meal, qty, note);
        if (res === "conflict") {
            setPending({ meal, qty, note });
        } else if (res === "sold_out") {
            toast(`${meal.name} is sold out`, "bad");
        } else {
            const have = cart.cart.lines.find((l) => l.meal.id === meal.id)?.qty || 0;
            if (typeof meal.left === "number" && have + qty > meal.left) {
                toast(
                    have >= meal.left
                        ? `Your tray already has all ${meal.left} available portions of ${meal.name}`
                        : `Only ${meal.left} left, so your tray is at the stock limit for ${meal.name}`,
                    "bad"
                );
            } else {
                toast(`${meal.name} added to tray`);
            }
            track("add_to_tray");
        }
    };

    const openDetail = (meal) => setDetailMeal(meal);

    const modal = (
        <>
            <Modal
                open={!!pending}
                onClose={() => setPending(null)}
                title="Start a new tray?"
                footer={
                    <>
                        <Button
                            variant="outline"
                            onClick={() => setPending(null)}
                        >
                            Keep current tray
                        </Button>
                        <Button
                            onClick={() => {
                                cart.replace(
                                    pending.meal,
                                    pending.qty,
                                    pending.note
                                );
                                toast("New tray started");
                                setPending(null);
                            }}
                        >
                            Start new tray
                        </Button>
                    </>
                }
            >
                <p className="text-sm text-ink-2">
                    Your tray has food from{" "}
                    <strong className="text-ink">{cart.vendorName}</strong>. A
                    tray can hold one kitchen's food at a time, so we can hand
                    it over together. Start a new tray with{" "}
                    <strong className="text-ink">
                        {pending?.meal.vendorName}
                    </strong>
                    ?
                </p>
            </Modal>

            {detailMeal && (
                <MealDetailModal
                    meal={detailMeal}
                    open={!!detailMeal}
                    onClose={() => setDetailMeal(null)}
                    onAdd={(m, qty, note) => {
                        add(m, qty, note);
                        setDetailMeal(null);
                    }}
                />
            )}
        </>
    );
    return { add, openDetail, modal };
}
