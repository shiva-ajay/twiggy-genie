# How food ordering MCP servers work in India

All links were checked on 26 Dec 2026. I only read public pages. I did not connect to any of these servers.

**Marks:** no mark = the company's own page says it. **[Reported]** = users said it in GitHub issues. **[Inferred]** = my own conclusion. **[Not confirmed]** = I could not prove it.

## Main answer

- **Swiggy, Zomato and Zepto have official MCP servers.** For **Blinkit I found only unofficial ones**.
- All three official servers are remote. The user signs in with OAuth in the browser, using phone number and OTP.
- The basic flow is the same everywhere: address → search → cart → user says yes → order → pay → track.
- Swiggy asks the AI to get a clear yes, but its order tool needs no proof of a preview. Zepto's order tools have a preview step **[Reported]**. Twiggy Genie needs a one-time confirmation id.

## Comparison

| | Swiggy | Zomato | Zepto | Blinkit | Twiggy Genie |
|---|---|---|---|---|---|
| Official server? | Yes | Yes | Yes | **None found** | Our own |
| Address | `mcp.swiggy.com/food`, `/im`, `/dineout` | `mcp-server.zomato.com/mcp` | `mcp.zepto.co.in/mcp` | – | `/mcp` |
| Login | OAuth + phone OTP | OAuth + phone OTP (OTP is **[Reported]**) | OAuth + phone OTP | – | Bearer token, 30 days |
| Tools | Food 20, Instamart 16, Dineout 11 | 11 | About 23 **[Reported]** | – | 8 |
| Payment | UPI, cash, Swiggy Money | UPI QR; others unclear | Cash, UPI, card, wallet, Reserve Pay | – | None |
| Cancel tool? | No | None listed | None seen **[Not confirmed]** | – | Yes |

## A typical order (Swiggy Food)

```mermaid
flowchart LR
  A[get_addresses] --> B[search_restaurants or search_menu]
  B --> C[update_food_cart]
  C --> D[get_food_cart]
  D --> E[get_payment_options]
  E --> F{User says yes?}
  F -- yes --> G[place_food_order]
  G -- UPI --> H[check_payment_status, then confirm_order]
  G -- cash --> I[track_food_order]
  H --> I
```

1. **Address.** The AI reads the saved addresses. If there are several, it asks which one. The answer becomes `addressId`. ([source](https://mcp.swiggy.com/builders/docs/reference/food/get_addresses.md))
2. **Dish.** The user says "biryani". This becomes `query`. The server returns dishes with ids, variants and add-ons. The AI must wait for the user to choose. ([source](https://mcp.swiggy.com/builders/docs/reference/food/search_menu.md))
3. **Cart.** The choice becomes `restaurantId` and `cartItems`, with any variants and add-ons. ([source](https://mcp.swiggy.com/builders/docs/reference/food/update_food_cart.md))
4. **Fresh data.** Search and menu give the current menu and stock. `get_food_cart` returns the live cart, with the final amount in `to_pay`. `get_payment_options` returns the live payment methods. ([cart](https://mcp.swiggy.com/builders/docs/reference/food/get_food_cart.md), [payment](https://mcp.swiggy.com/builders/docs/reference/food/get_payment_options.md))
5. **Yes.** The AI shows the items, cost, payment method and full address. It waits for a clear yes. ([source](https://mcp.swiggy.com/builders/docs/reference/food/place_food_order.md))
6. **Pay.** A cash order is placed at once. A UPI order stays `PENDING_PAYMENT` until the user pays. ([source](https://mcp.swiggy.com/builders/docs/build/recipes/pay-with-upi.md))

## Swiggy (official)

**Connect.** It uses Streamable HTTP and OAuth 2.1 with PKCE. An access token lasts 5 days and can be refreshed ([login](https://mcp.swiggy.com/builders/docs/start/authenticate.md)). The guide covers Claude Desktop, ChatGPT, Cursor, VS Code and Windsurf ([apps](https://mcp.swiggy.com/builders/docs/start/consumer/use-in-ai-client.md)). Builders must apply for production access ([access](https://mcp.swiggy.com/builders/docs/operate/access.md)). A fourth server, Scenes, sells event tickets.

**Main tools.**
- **[Food](https://mcp.swiggy.com/builders/docs/reference/food/index.md):** the tools in the flow above, plus `get_restaurant_menu`, `fetch_food_coupons`, `apply_food_coupon`, `flush_food_cart` and `get_food_orders`.
- **[Instamart](https://mcp.swiggy.com/builders/docs/build/recipes/order-groceries.md):** `search_products`, `your_go_to_items`, `update_cart`, `get_cart`, `checkout`, `track_order`. Each pack size has its own `spinId`. The minimum order is ₹99.
- **[Dineout](https://mcp.swiggy.com/builders/docs/build/recipes/book-a-table.md):** `search_restaurants_dineout`, `get_available_slots`, `book_table`, `get_booking_status`. The AI confirms the date, time and number of guests. `book_table` needs `slotId`, `itemId`, `reservationTime` and `guestCount`.

**Safety.**
- `place_food_order` needs only `addressId`. The "ask first" rule is written in the tool description, so the AI must obey it. I saw no confirmation id **[Inferred: the server cannot check that the user said yes]**.
- Calling it twice can order twice. After a timeout, the AI must check the active orders and not simply retry ([source](https://mcp.swiggy.com/builders/docs/build/ship-to-production.md)).
- No tool cancels an order. Food users are sent to the app, and [Instamart](https://mcp.swiggy.com/builders/docs/reference/instamart/checkout.md) users to customer care.
- Adding a dish from another restaurant replaces the whole cart. The AI should warn the user first.

**Swiggy's pages disagree.** Its [GitHub README](https://github.com/Swiggy/swiggy-mcp-server-manifest) says cash only and no third-party apps. The newer docs describe [UPI](https://mcp.swiggy.com/builders/blog/2026-07-10-mcp-payments-upi.md) and builder access. A ₹1000 food cart limit is in the [April changelog](https://mcp.swiggy.com/builders/docs/operate/changelog.md) and the [order recipe](https://mcp.swiggy.com/builders/docs/build/recipes/order-food.md). I could not confirm that it applies to every user.

## Zomato (official)

**Connect.** The [README](https://github.com/Zomato/mcp-server-manifest) covers Claude and VS Code, and also allows ChatGPT's sign-in address. Third-party apps are not allowed now. Zomato calls the server "only for testing purposes".

**Tools.** [Claude's directory](https://claude.com/connectors/zomato) lists 11: `get_saved_addresses_for_user`, `get_restaurants_for_keyword`, `get_menu_items_listing`, `get_restaurant_menu_by_categories`, `get_cart_offers`, `create_cart`, `checkout_cart`, `get_order_tracking_info`, `get_order_history`, `bind_user_number`, `bind_user_number_verify_code`. The last two link a phone number, which is needed to order ([Zomato's reply](https://github.com/Zomato/mcp-server-manifest/issues/14#issuecomment-3460092444)).

**Flow.** Choose an address, search, read the menu, `create_cart`, then `checkout_cart` and pay by QR **[order of steps Inferred from the names]**. `create_cart` took `res_id`, `items`, `address_id`, and optional `promo_code` and `payment_type`, in January 2026 **[Reported]** ([issue 49](https://github.com/Zomato/mcp-server-manifest/issues/49)).

**Safety.** I found no published confirmation rule, order limit or cancel rule. Users report missing packaging charges in the cart total ([issue 71](https://github.com/Zomato/mcp-server-manifest/issues/71)) and problems with add-ons ([issue 68](https://github.com/Zomato/mcp-server-manifest/issues/68)). In 2025 a Zomato developer also mentioned pay later and cash ([issue 11](https://github.com/Zomato/mcp-server-manifest/issues/11#issuecomment-3463855605)), but the README lists only QR.

## Zepto (official)

**Connect.** The [README](https://github.com/zeptonow/mcp) covers Claude, Cursor, VS Code and ChatGPT (beta). It uses [Streamable HTTP](https://github.com/zeptonow/mcp/issues/18). Other apps must ask Zepto to approve their sign-in address. The GitHub account has no "verified" badge, but the server is on a Zepto domain.

**Tools.** Zepto describes features but publishes no tool list. Users report `list_saved_addresses`, `select_saved_address`, `search_products`, `update_cart`, `view_cart`, `get_payment_methods`, `create_order` (cash), `create_online_payment_order`, `create_wallet_order` and `list_order_history` **[Reported]** ([issue 35](https://github.com/zeptonow/mcp/issues/35), [issue 31](https://github.com/zeptonow/mcp/issues/31)).

**Safety.** The order tools are called twice **[Reported]**. With `confirmOrder: false` they return a preview with the bill and address. With `confirmOrder: true` they place the order ([issue 35](https://github.com/zeptonow/mcp/issues/35)). Orders are real, and there is no test mode. The README says the cart stays in sync with the account, but a Zepto team member says the app cart and the MCP cart are [separate](https://github.com/zeptonow/mcp/issues/73#issuecomment-7013782505). I found no published order limit or cancel rule.

The older Zepto Cafe tool is different. A Zepto employee built it, and it controls a web browser ([news](https://analyticsindiamag.com/ai-news-updates/zepto-cafe-now-lets-you-order-via-ai-models)).

## Blinkit (no official server found)

I checked web search, Claude's directory address for Blinkit, and Blinkit's old GitHub account (`grofers`). This does not prove that none exists.

Community projects are **unofficial**. [One](https://github.com/yniks/blinkit-mcp) copies Blinkit's private app requests and gets past its bot protection. [Another](https://github.com/hereisSwapnil/blinkit-mcp) controls a browser and has a `pay_now` tool. They can break at any time and may break Blinkit's rules **[Inferred]**. We should not copy this.

## What Twiggy Genie does the same, what differs, and what we could learn

I checked these points in `backend/app`.

**Same**
- Streamable HTTP, and a bearer token on every request. Like Swiggy, each request stands alone.
- Search → cart → review → order → track. One restaurant per cart.

**Different**
- **Stronger order check.** `place_order` needs a `confirmation_id` from `preview_order`. It works once, expires in 10 minutes by default, and stops working if the cart or profile changes. So a repeated call cannot order twice.
- **Our own chat is stricter still.** Genie's AI cannot call `place_order`. Our code calls it after a plain yes. With an outside app such as Claude, the server knows a preview was made, but it **cannot prove the user said yes**.
- **Safer cart switch.** We refuse a dish from another restaurant unless `replace_cart` is true.
- **Allergies and diet** are checked by the server. I did not see this in the tools I read elsewhere.
- **We have a cancel tool**, until the food leaves the restaurant.
- **We have less:** no OAuth, payment, variants, add-ons or coupons. The address comes from the profile. Our menu is our own database, not live restaurant data.

**What we could learn**
1. **Ask for an address.** We allow an order with no saved address. The preview shows it as empty, but nothing stops the order. This is the most useful small fix.
2. **Use OAuth** if outside apps should connect without pasting a token.
3. **Prefer "set" over "add" for retries.** Swiggy's cart calls send the final quantity, so repeating one is safe. Our default mode is "add", so a repeat adds more.
4. **If we add payment,** keep "waiting for payment" separate from "placed".

**Interview line:** "Swiggy tells the AI to ask first. My server also needs a one-time id from a preview, so the AI cannot skip the preview or order twice with the same id."
