import { Override } from "framer"
import * as React from "react"

// Toggle to enable debug logging
const DEBUG = true

const MERCH_STORAGE_KEY = "merchOrder"

function MerchOrderRedirect(): JSX.Element | null {
    React.useEffect(() => {
        const cleanup = initMerchOrder()
        return cleanup
    }, [])

    return null
}

export function OrderRedirect(): Override {
    // Avoid accessing `window`/`document` during SSR/runtime without DOM
    if (typeof window !== "undefined" && typeof document !== "undefined") {
        const win = window as any
        if (!win.__merchOrderInitialized) {
            win.__merchOrderInitialized = true
            // Run init synchronously; no cleanup available from override lifecycle
            initMerchOrder()
        }
    }

    return {}
}

function initMerchOrder(): (() => void) {
    if (DEBUG) console.log("MerchOrder:initMerchOrder start");
    // We'll keep a mutable reference to the current form and update it
    // whenever the DOM changes. React/rerenders can replace the form node
    // on refresh, so relying on a single reference caused us to scan the
    // wrong element after hydration.
    let formRef: HTMLFormElement | null = document.querySelector("form") as HTMLFormElement | null
    let submitAttachedForm: HTMLFormElement | null = null
    let orderIdInput: HTMLInputElement | null = null
    let orderId: string = ""
    let totalsContainer: HTMLDivElement | null = null
    let shirtsDisplay: HTMLElement | null = null
    let amountDisplay: HTMLElement | null = null
    let initialized = false
    let updateTotals: () => void

    let observer: MutationObserver | null = null

    const ensureForm = () => {
        const f = document.querySelector("form") as HTMLFormElement | null
        if (f && f !== formRef) {
            formRef = f
            // reattach orderID input if needed
            orderIdInput = formRef.elements.namedItem("orderID") as HTMLInputElement | null
            if (!orderIdInput) {
                orderIdInput = document.createElement("input")
                orderIdInput.type = "hidden"
                orderIdInput.name = "orderID"
                formRef.appendChild(orderIdInput)
            }
            // ensure submit listener on new form
            if (submitAttachedForm && submitAttachedForm !== formRef) {
                submitAttachedForm.removeEventListener("submit", handleSubmit)
            }
            formRef.addEventListener("submit", handleSubmit)
            submitAttachedForm = formRef
        }
        return formRef
    }

    const tryInit = () => {
        if (initialized) return
        const form = ensureForm()
        if (!form) return
        initialized = true
        if (DEBUG) console.log("MerchOrder:tryInit form ready", {form});

        const makeOrderId = () => {
            const now = new Date()
            const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`
            return `SWAG-${dateStr}-${Math.random().toString(36).slice(2, 8)}`
        }

        let orderId = makeOrderId()
        if (orderIdInput) {
            const inp = orderIdInput as HTMLInputElement
            inp.value = orderId
        }

        // Do not create an injected totals UI (avoids undesired page rendering).
        // We will update Framer form fields and any on-screen Framer layers directly.
        totalsContainer = document.getElementById("merch-order-totals") as HTMLDivElement | null
        shirtsDisplay = null
        amountDisplay = null

        // If a leftover totals container exists (from prior debug), remove it to avoid visible text.
        try {
            if (totalsContainer && totalsContainer.parentNode) {
                totalsContainer.parentNode.removeChild(totalsContainer)
            }
        } catch {}

        // Helpers to find Framer-rendered fields (inputs, text layers, or custom attrs)
        // (rest of the file continues unchanged after this point)
    }

    // watch for the form appearing/replacing
    // run initial attempt; observer setup will come later once helpers are defined
    tryInit()
    const findElementByNameOrId = (name: string): Element | null => {
        const form = ensureForm();
        let el: Element | null = null
        if (form) {
            el = form.querySelector(`[name="${name}"]`) || document.querySelector(`[name="${name}"]`)
            if (el && isLikelyTarget(el)) return el
            el = form.querySelector(`#${name}`) || document.querySelector(`#${name}`)
            if (el && isLikelyTarget(el)) return el
        }
        el = document.querySelector(`[data-name="${name}"]`) || document.querySelector(`[data-framer-name="${name}"]`)
        if (el && isLikelyTarget(el)) return el
        el = document.querySelector(`[aria-label="${name}"]`)
        if (el && el.tagName !== "SCRIPT" && isLikelyTarget(el)) return el

        const labels = Array.from(document.querySelectorAll("label,div,span,p"))
        for (const lbl of labels) {
            if (lbl.tagName === "SCRIPT") continue
            const txt = (lbl.textContent || "").trim()
            if (!txt) continue
            if (txt.toLowerCase().includes(name.toLowerCase()) || txt.toLowerCase().includes(name.replace(/([A-Z])/g, " $1").toLowerCase())) {
                const sibling = lbl.nextElementSibling as Element | null
                if (sibling && isLikelyTarget(sibling)) return sibling
                const input = lbl.querySelector("input,span,div") as Element | null
                if (input && isLikelyTarget(input)) return input
            }
        }

        return null
    }

    const findDisplayByLabel = (labelText: string): Element | null => {
        const nodes = Array.from(document.querySelectorAll("label,div,span,p"))
        for (const n of nodes) {
            if (n.tagName === "SCRIPT") continue
            const txt = (n.textContent || "").trim().toLowerCase()
            if (!txt) continue
            if (txt.includes(labelText.toLowerCase())) {
                const next = n.nextElementSibling as Element | null
                if (next && next.tagName !== "SCRIPT") {
                    if (isLikelyTarget(next)) return next
                }
                const within = n.parentElement?.querySelector("input,span,div,output") as Element | null
                if (within && within.tagName !== "SCRIPT") {
                    if (isLikelyTarget(within)) return within
                }
            }
        }
        return null
    }

    const describeEl = (el: Element | null) => {
        if (!el) return null
        try {
            const attrs = (el.getAttributeNames && el.getAttributeNames()) || []
            const rect = (el as Element).getBoundingClientRect ? (el as Element).getBoundingClientRect() : null
            return {
                tag: el.tagName,
                id: (el as HTMLElement).id || null,
                name: el.getAttribute?.("name") || null,
                dataName: el.getAttribute?.("data-name") || el.getAttribute?.("data-framer-name") || null,
                aria: el.getAttribute?.("aria-label") || null,
                classes: (el as HTMLElement).className ? String((el as HTMLElement).className).split(" ").slice(0, 6) : [],
                text: ((el.textContent || "") + "").trim().slice(0, 120),
                attrs: attrs.slice(0, 10),
                rect: rect ? { top: Math.round(rect.top), left: Math.round(rect.left), width: Math.round(rect.width), height: Math.round(rect.height) } : null,
            }
        } catch {
            return { tag: el.tagName }
        }
    }

    const isTotalsTarget = (field: Element | null) => {
        if (!field) return false
        try {
            const name = field.getAttribute?.("name") || field.getAttribute?.("data-name") || field.getAttribute?.("data-framer-name") || field.getAttribute?.("aria-label") || ""
            const n = String(name).toLowerCase()
            return n === "totalshirtquantity" || n === "amount" || n.includes("total")
        } catch {
            return false
        }
    }

    const isLikelyTarget = (el: Element | null) => {
        if (!el) return false
        // Avoid Framer layout container elements (those with layout-hint attributes)
        try {
            const attrs = (el.getAttributeNames && el.getAttributeNames()) || []
            if (attrs.some((a: string) => a.startsWith("data-framer-layout-hint"))) return false
        } catch {}
        const tag = el.tagName
        // Prefer form controls and small text containers
        if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "OUTPUT") return true
        if (tag === "SPAN") return true
        // For DIVs, avoid very large containers
        if (tag === "DIV") {
            const txt = (el.textContent || "").trim()
            if (txt.length > 200) return false
            // also prefer if it contains a small numeric value
            if (/^[\s\$]*[0-9,.]+$/.test(txt)) return true
        }
        // prefer elements with small text content
        const content = (el.textContent || "").trim()
        if (content.length > 0 && content.length < 200 && content.length < 1000) return true
        return false
    }

    // Refine setFieldValue to ensure updates are applied correctly
    const setFieldValue = (field: Element | null, value: string) => {
        if (!field) return;
        if (field.tagName === "SCRIPT") return;

        try {
            const attrs = (field.getAttributeNames && field.getAttributeNames()) || [];
            if (attrs.some((a: string) => a.startsWith("data-framer-layout-hint"))) return;
        } catch {}

        // Only update value for input, textarea, select, or output elements
        if (
            field instanceof HTMLInputElement ||
            field instanceof HTMLTextAreaElement ||
            field instanceof HTMLSelectElement ||
            field instanceof HTMLOutputElement
        ) {
            const input = field as HTMLInputElement;
            if (input.value === value) return;

            const valueSetter = Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value"
            )?.set;
            const hadFocus = document.activeElement === input;

            if (valueSetter) {
                valueSetter.call(input, value);
            } else {
                input.value = value;
            }

            let inputEvent: Event;
            try {
                inputEvent = typeof InputEvent === "function" ? new InputEvent("input", { bubbles: true }) : new Event("input", { bubbles: true });
            } catch {
                inputEvent = new Event("input", { bubbles: true });
            }

            input.dispatchEvent(inputEvent);
            input.dispatchEvent(new Event("change", { bubbles: true }));
            try {
                if (isTotalsTarget(input)) console.log("MerchOrder:setFieldValue - set input value", { name: input.name || input.getAttribute("aria-label"), value: input.value, desc: describeEl(input) });
            } catch {}

            if (hadFocus) {
                try {
                    input.focus({ preventScroll: true });
                } catch {
                    input.focus();
                }
            }
            return;
        }
        // Do not update textContent or value for other element types (div, span, etc.)
        // This prevents accidental replacement of unrelated elements.
    };

    // --- Totals state ---
    let latestTotals = {
        totalQty: 0, // All items
        totalShirtQty: 0,
        totalAmount: 0,
        deliveryAmount: 0,
        totalsByCategory: {} as Record<string, { quantity: number; cost: number }>,
    };

    // --- Calculate totals from form ---
    const calculateTotals = () => {
        const form = ensureForm();
        if (!form) return;

        const defaultPrice = 20; // Fallback price if none found

        // Reset totals
        latestTotals.totalQty = 0;
        latestTotals.totalShirtQty = 0;
        latestTotals.totalAmount = 0;
        latestTotals.deliveryAmount = 0;
        latestTotals.totalsByCategory = {};

        // Track previous product values for logging
        if (!window.__merchOrderPrevValues) window.__merchOrderPrevValues = {};
        const prevValues = window.__merchOrderPrevValues;
        const all = Array.from(form.querySelectorAll("input,select,textarea,output"));
        for (const el of all) {
            let debugInfo = {};
            if (el instanceof HTMLInputElement) {
                const t = el.type.toLowerCase();
                debugInfo["type"] = t;
                const name = el.getAttribute("name") || "";
                const ctx = buildContext(el);
                // Only log hats and mugs fields
                const isHatOrMug = name.toLowerCase().includes("hat") || name.toLowerCase().includes("mug") || ctx.includes("hat") || ctx.includes("mug");
                if (t === "checkbox" || t === "radio" || el.classList.contains("framer-form-boolean-input")) {
                    if (DEBUG && isHatOrMug) console.log("[MerchOrder] Skipped input (checkbox/radio/boolean)", { name, type: t });
                    continue;
                }
                // Exclude only if name contains 'total', 'amount', or 'delivery'
                let exclusionReason = "";
                if (name.toLowerCase().includes("total")) exclusionReason = "name contains 'total'";
                else if (name.toLowerCase().includes("amount")) exclusionReason = "name contains 'amount'";
                else if (name.toLowerCase().includes("delivery")) exclusionReason = "name contains 'delivery'";
                if (exclusionReason) {
                    if (DEBUG && isHatOrMug) console.log(`[MerchOrder] Skipped input (name exclusion: ${exclusionReason})`, { name, context: ctx });
                    continue;
                }
                // Accept hidden inputs if their name looks like a product (has at least 3 segments and last is a number)
                if (t === "hidden") {
                    const parts = name.split("-");
                    const maybePrice = parts[parts.length - 1];
                    if (!(parts.length >= 3 && !isNaN(parseFloat(maybePrice)))) {
                        if (DEBUG && isHatOrMug) console.log("[MerchOrder] Skipped input (hidden, not product)", { name, type: t });
                        continue;
                    }
                } else if (t !== "text" && t !== "number" && t !== "") {
                    if (DEBUG && isHatOrMug) console.log("[MerchOrder] Skipped input (not text/number)", { name, type: t });
                    continue;
                }
            }

            const val = extractValue(el);
            debugInfo["value"] = val;
            if (val === 0 || val < 0 || Math.abs(val) > 1000) {
                if (DEBUG) console.log("[MerchOrder] Skipped input (value out of range)", { name: el.getAttribute("name"), value: val });
                continue;
            }

            const ctx = buildContext(el);
            debugInfo["context"] = ctx;
            // Context exclusion removed; only name exclusion remains

            // Extract price from the last segment of the input name (e.g., shirts-unisex-english-raspberry-Small-25)
            let price = defaultPrice;
            const name = el.getAttribute("name") || "";
            debugInfo["name"] = name;
            if (name) {
                const parts = name.split("-");
                const maybePrice = parts[parts.length - 1];
                const parsed = parseFloat(maybePrice);
                if (!isNaN(parsed)) price = parsed;
            }
            debugInfo["price"] = price;

            // Unified category extraction: always remove price and size from the end for all categories
            let category = "unknown";
            if (name) {
                const parts = name.split("-");
                // Remove price if last part is a number
                if (parts.length > 1 && !isNaN(parseFloat(parts[parts.length - 1]))) parts.pop();
                // Remove size if last part is a known size
                const last = parts[parts.length - 1].toLowerCase();
                const isSize = ["small","medium","large","xlarge","xxlarge","xxxl","xxxl","one size","xl","xxl","xxxl","xxxxl","xxxxxl"].includes(last);
                if (isSize) parts.pop();
                category = parts.join("-");
            }
            debugInfo["category"] = category;

            if (DEBUG) console.log("[MerchOrder] Scanned input", debugInfo);

            // Only log if value actually changed
            if (DEBUG && name) {
                const prev = prevValues[name];
                if (prev !== val && val > 0) {
                    console.log(`[MerchOrder] Product input changed: ${name} | Value: ${val} | Price: ${price} | Category: ${category}`);
                }
                prevValues[name] = val;
            }

            if (!latestTotals.totalsByCategory[category]) {
                latestTotals.totalsByCategory[category] = { quantity: 0, cost: 0 };
            }

            latestTotals.totalsByCategory[category].quantity += val;
            latestTotals.totalsByCategory[category].cost += val * price;

            // Sum all items for main total
            latestTotals.totalQty += val;
            // Only update totalShirtQty for fields with name containing 'shirts-'
            if (name.toLowerCase().startsWith("shirts-")) {
                latestTotals.totalShirtQty += val;
            }
        }

        // Check for delivery checkbox and add its value to the total amount
        const deliveryCheckbox = form.querySelector("input[type='checkbox'][name='Delivery']") as HTMLInputElement | null;
        if (deliveryCheckbox && deliveryCheckbox.checked) {
            const deliveryValue = parseFloat(deliveryCheckbox.value) || 0;
            latestTotals.deliveryAmount = deliveryValue;
        } else {
            latestTotals.deliveryAmount = 0; // Reset delivery amount if unchecked
        }

        // Recalculate total amount including delivery
        latestTotals.totalAmount = Object.values(latestTotals.totalsByCategory).reduce(
            (sum, { cost }) => sum + cost,
            0 // Start with 0 for the sum
        );

        // Add delivery amount to totalAmount
        latestTotals.totalAmount += latestTotals.deliveryAmount;
    };

    // --- Update Framer fields ---
    updateTotals = () => {
        ensureForm();
        calculateTotals();
        const amountField = findElementByNameOrId("amount");
        // Track changed totals fields for logging
        const changedTotals: Array<{ field: string; value: string }> = [];

        // Update totalShirtQuantity field with only shirt quantity
        const totalShirtQuantityField = findElementByNameOrId("totalShirtQuantity");
        if (totalShirtQuantityField) {
            const prev = (totalShirtQuantityField as any).value ?? totalShirtQuantityField.getAttribute?.("value") ?? totalShirtQuantityField.textContent;
            const newVal = String(latestTotals.totalShirtQty);
            if (String(prev) !== newVal) {
                changedTotals.push({ field: "totalShirtQuantity", value: newVal });
            }
            setFieldValue(totalShirtQuantityField, newVal);
        }

        // Update amount field
        if (amountField) {
            const prev = (amountField as any).value ?? amountField.getAttribute?.("value") ?? amountField.textContent;
            const newVal = String(latestTotals.totalAmount);
            if (String(prev) !== newVal) {
                changedTotals.push({ field: "amount", value: newVal });
            }
            setFieldValue(amountField, newVal);
        }

        // Dynamically update hidden fields for all categories
        if (latestTotals.totalsByCategory) {
            Object.entries(latestTotals.totalsByCategory).forEach(([category, data]) => {
                // Convert category to a field name, e.g., "totalHats" from "hats-white-One Size-24"
                // Use only the first segment (before '-') and capitalize
                const base = category.split('-')[0];
                const fieldName = `total${base.charAt(0).toUpperCase()}${base.slice(1)}`;
                // Skip shirts here, since totalShirtQuantity is handled above
                if (base.toLowerCase() === "shirts") return;
                const field = findElementByNameOrId(fieldName);
                if (field) {
                    const prev = (field as any).value ?? field.getAttribute?.("value") ?? field.textContent;
                    const newVal = String(data.quantity);
                    if (String(prev) !== newVal) {
                        changedTotals.push({ field: fieldName, value: newVal });
                    }
                    setFieldValue(field, newVal);
                }
            });
        }
        // persist current totals (and customer info) for embed component and other pages
        try {
            const form = ensureForm();
            const firstName = form ? (form.elements.namedItem("First") as HTMLInputElement)?.value || "" : "";
            const lastName = form ? (form.elements.namedItem("Last") as HTMLInputElement)?.value || "" : "";
            const email = form ? (form.elements.namedItem("Email") as HTMLInputElement)?.value || "" : "";

            const orderObj = {
                orderId,
                firstName,
                lastName,
                email,
                amount: String(latestTotals.totalAmount),
                totalShirtQuantity: latestTotals.totalQty, // All items
                deliveryAmount: latestTotals.deliveryAmount,
                totalsByCategory: latestTotals.totalsByCategory, // Include dynamic categories
            };
            sessionStorage.setItem(MERCH_STORAGE_KEY, JSON.stringify(orderObj));
            try {
                window.dispatchEvent(new CustomEvent("merchOrder:updated", { detail: orderObj }));
            } catch {}
        } catch (err) {
            if (DEBUG) console.log("updateTotals: failed to persist order", err);
        }
        // Log only changed totals fields
        if (DEBUG && changedTotals.length > 0) {
            changedTotals.forEach(({ field, value }) => {
                console.log(`[MerchOrder] Totals field changed: ${field} = ${value}`);
            });
        }
    };

    // Debounce updateTotals to prevent rapid calls
    const debounce = (func: Function, wait: number) => {
        let timeout: number;
        return (...args: any[]) => {
            clearTimeout(timeout);
            timeout = window.setTimeout(() => func(...args), wait);
        };
    };

    const debouncedUpdateTotals = debounce(updateTotals, 100);

    document.addEventListener("input", debouncedUpdateTotals);
    document.addEventListener("change", debouncedUpdateTotals);
    updateTotals();
    // some form controls may be inserted after our initial run (async/framework
    // rendering). do another calculation on the next tick and a little later
    // just to be safe.
    requestAnimationFrame(updateTotals);
    setTimeout(updateTotals, 300);

    // watch for form being added/replaced after init; we now have updateTotals defined
    observer = new MutationObserver(() => {
        tryInit()
        if (initialized) {
            try {
                updateTotals()
            } catch {}
            if (observer) {
                observer.disconnect()
                observer = null
            }
        }
    })
    observer.observe(document.documentElement || document.body, { childList: true, subtree: true })

    const handleSubmit = (e: Event) => {
        e.preventDefault();
        const form = ensureForm();
        if (!form) return;

        // Remove hidden fields with price- in the name before submission
        const priceFields = form.querySelectorAll('input[type="hidden"][name^="price-"]');
        priceFields.forEach(field => field.parentNode?.removeChild(field));

        // Always recalculate totals before submit
        calculateTotals();
        const firstName = (form.elements.namedItem("First") as HTMLInputElement)?.value || "";
        const lastName = (form.elements.namedItem("Last") as HTMLInputElement)?.value || "";
        const email = (form.elements.namedItem("Email") as HTMLInputElement)?.value || "";
        const amount = String(latestTotals.totalAmount);
        const orderIdField = form.elements.namedItem("orderID") as HTMLInputElement | null;
        if (orderIdField && orderIdField.value) {
            orderId = orderIdField.value;
        }
        const params = new URLSearchParams({
            fn: firstName,
            ln: lastName,
            em: email,
            am: amount,
            ms: orderId,
        });
        const ngpUrl = `https://secure.ngpvan.com/c2-FlrXAK0-WOamN2VeEaw2?${params.toString()}`;
        // Persist the order for the payment/embed page and broadcast an update
        try {
            const orderObj = {
                orderId,
                firstName,
                lastName,
                email,
                amount: String(latestTotals.totalAmount),
                totalShirtQuantity: latestTotals.totalShirtQty,
                deliveryAmount: latestTotals.deliveryAmount,
                totalsByCategory: latestTotals.totalsByCategory, // Include dynamic categories
            };
            sessionStorage.setItem(MERCH_STORAGE_KEY, JSON.stringify(orderObj));
            try {
                window.dispatchEvent(new CustomEvent("merchOrder:updated", { detail: orderObj }));
            } catch {}
        } catch (err) {}
        (window as any).ngpCheckoutUrl = ngpUrl;
    };


    return () => {
        document.removeEventListener("input", debouncedUpdateTotals);
        document.removeEventListener("change", debouncedUpdateTotals);
        if (submitAttachedForm) {
            submitAttachedForm.removeEventListener("submit", handleSubmit);
        }
        if (observer) {
            observer.disconnect();
            observer = null;
        }
        // Remove totals UI if we created it
        try {
            if (totalsContainer && totalsContainer.parentNode) {
                totalsContainer.parentNode.removeChild(totalsContainer);
            }
        } catch {}
    };
}

const extractValue = (el: Element): number => {
    let raw = "";
    if ((el as any).value !== undefined) raw = (el as any).value;
    else raw = el.textContent || el.getAttribute("value") || "";
    // if the string has letters and digits both (e.g. sku names) ignore
    if (/[A-Za-z]/.test(String(raw)) && /[0-9]/.test(String(raw))) {
        return 0;
    }
    // strip anything that's not digit, dot, minus
    const cleaned = String(raw).replace(/[^0-9.\-]/g, "");
    return parseFloat(cleaned) || 0;
};

const buildContext = (el: Element): string => {
    const parts: string[] = [];
    try { parts.push(el.getAttribute("name") || ""); } catch {}
    try { parts.push(el.getAttribute("id") || ""); } catch {}
    try { parts.push(el.getAttribute("aria-label") || ""); } catch {}
    try { parts.push(el.getAttribute("data-name") || ""); } catch {}
    try { parts.push(el.getAttribute("data-framer-name") || ""); } catch {}
    const prev = el.previousElementSibling;
    if (prev && /label|div|span|p/i.test(prev.tagName)) {
        parts.push((prev.textContent || "").trim());
    }
    const parentLabel = el.closest("label");
    if (parentLabel) parts.push((parentLabel.textContent || "").trim());
    // include some parent container text for context (useful for grouped controls)
    let container = el.parentElement;
    while (container && container !== document.body && parts.join(" ").length < 200) {
        const txt = (container.textContent || "").trim();
        if (txt) parts.push(txt);
        container = container.parentElement;
    }
    return parts.join(" ").toLowerCase();
};

const findPriceNearby = (el: Element): number | null => {
    let container: Element | null = el;
    let text = "";
    while (container && text.length < 200) {
        text += " " + (container.textContent || "");
        container = container.parentElement;
    }
    const m = text.match(/\$\s*([0-9]+(?:\.[0-9]+)?)/);
    if (m) return parseFloat(m[1]);
    return null;
};
