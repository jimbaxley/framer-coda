# MerchOrder Framer Code Override

## Overview

This Framer Code Override, `MerchOrder`, is designed to enhance and automate the behavior of a merchandise order form within a Framer site. It dynamically manages order totals, product quantities, and form field synchronization, ensuring a seamless and accurate checkout experience for users.

## Key Features

- **Automatic Order ID Generation:** Generates a unique order ID for each session and injects it into the form.
- **Dynamic Totals Calculation:** Scans all relevant form fields to calculate total quantities, shirt quantities, per-category totals, and the overall order amount (including delivery if selected).
- **Field Synchronization:** Updates Framer form fields and on-screen layers in real time as users interact with the form, ensuring all totals and quantities are always accurate.
- **Session Persistence:** Stores the current order state (totals, customer info, etc.) in `sessionStorage` for use across pages or embedded components.
- **Mutation Observation:** Watches for dynamic changes to the form (e.g., fields added/removed by Framer or other scripts) and re-initializes logic as needed.
- **Custom Event Dispatch:** Broadcasts updates via a `merchOrder:updated` event on the `window` object for integration with other scripts or components.
- **Debug Logging:** Toggleable debug mode for detailed logging during development.

## How It Works

1. **Initialization:**
   - On mount, the override attaches to the first `<form>` element found in the DOM.
   - It injects a hidden `orderID` field if not present and attaches a submit handler.
   - A MutationObserver ensures the logic reattaches if the form is replaced.

2. **Totals Calculation:**
   - Listens for `input` and `change` events to recalculate totals whenever the user updates the form.
   - Totals are calculated by scanning all product-related fields, extracting quantities and prices, and updating summary fields (e.g., `amount`, `totalShirtQuantity`).
   - Category-specific totals are also calculated and can be mapped to custom fields (e.g., `totalHats`).

3. **Form Submission:**
   - On submit, the override recalculates totals, cleans up hidden price fields, and persists the order state.
   - It constructs a URL for an external payment/checkout system (e.g., NGP VAN) with all relevant order details.

4. **Session Storage:**
   - The current order (including customer info and totals) is saved to `sessionStorage` under the key `merchOrder` for use on other pages or by embedded components.

5. **Custom Events:**
   - Dispatches a `merchOrder:updated` event on the `window` object whenever totals are updated, allowing other scripts to react to changes.

## Usage

1. **Add the Override:**
   - Import and apply the `OrderRedirect` override to a Framer component or page that contains your merchandise order form.

2. **Configure Form Fields:**
   - Ensure your form fields are named according to the expected conventions (e.g., `shirts-unisex-english-raspberry-Small-25` for products, `amount` for total amount, `totalShirtQuantity` for shirt count).
   - The override will automatically find and update these fields.

3. **Listen for Updates (Optional):**
   - Other scripts can listen for the `merchOrder:updated` event to react to order changes.

## Customization

- **Debug Mode:** Set the `DEBUG` constant to `false` to disable console logging in production.
- **Field Names:** Adjust the logic in the override if your form uses different field naming conventions.

## File Structure

- `MerchOrder.tsx` — Main override logic (place this in your Framer project).

## License

MIT License. See file header for details if present.
