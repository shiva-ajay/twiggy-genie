# Swiggy design rules

What we learned from Swiggy and other food delivery apps, and what it means for Twiggy Genie.
Started on 26 December 2026.

- **Swiggy** = from a source, linked. "(preview)" means only the search preview could be read.
- **For us** = our own decision, based on it.

We follow the ideas. The mascot, icons and pictures are our own, and the drawings below
are our own sketches, not Swiggy screenshots.

## The 10 rules to remember

1. Show few choices. Swiggy's limit in chat is 10 dishes; our cards show up to 6.
2. Say in one short reason why a dish is suggested: "under ₹300, veg, 19 minutes".
3. Show the full total before asking for a yes.
4. Never order without a clear yes to the dishes, total and address.
5. If a new dish empties the cart, say what was removed and offer Undo.
6. Say only what really happened. Never "placed" before it is placed.
7. Jokes only when nothing is at stake. Plain words for money, allergies and errors.
8. Animations are short: 0.1 to 0.3 seconds.
9. Text needs a contrast of at least 4.5 to 1. White on Swiggy's orange has only about 3.25.
10. Never add anything the user didn't ask for: no tips, extras or hidden fees.

## 1. Colour and letters

**Swiggy** ([brand book](https://www.swiggy.com/corporate/wp-content/uploads/2026/07/swiggy-brandbook.pdf))
- Mostly orange `#FF5200`, then "salt" `#FFEDE3`, then white.
- One typeface, Gilroy: extra bold headings, medium subheadings, light body text.
- Line height is 1.1 × the size for headings, and 1.4 × for body text.
- Sentence case, left aligned, with clearly different text sizes.
- Content sits in rounded boxes.

**For us**
- One strong main colour, on quiet, light surfaces.
- Our own colour and fonts, not Swiggy's orange and Gilroy.
- Buttons need a dark enough colour for white text.

## 2. Ordering through an AI

This is the most useful part, because Swiggy has written rules for assistants like Genie.

| Swiggy's rule | For us |
|---|---|
| At most 8 restaurants or 10 dishes in chat ([source](https://mcp.swiggy.com/builders/docs/build/agent-patterns/voice-vs-chat.md)) | Up to 6 dish cards |
| Show the cart as item, quantity, price and total (same source) | The cart and order slip do this |
| Show the cart, total and address, ask, and wait for a clear yes ([source](https://mcp.swiggy.com/builders/docs/reference/food/place_food_order.md)) | Our code enforces it |
| Read the cart again before changing or confirming it ([source](https://mcp.swiggy.com/builders/docs/build/agent-patterns/multi-turn-state.md)) | A changed cart needs a new preview |
| Say what will be lost before emptying a cart (same source) | We add the dish at once, then say what was removed and offer Undo |
| Never blindly repeat an order after a timeout ([source](https://mcp.swiggy.com/builders/docs/build/ship-to-production.md)) | Each confirmation ID works only once |
| Never show IDs or codes ([source](https://mcp.swiggy.com/builders/docs/build/agent-patterns/voice-vs-chat.md)) | Genie is told not to |
| After a search, wait for the user before adding to the cart ([source](https://mcp.swiggy.com/builders/docs/reference/food/search_menu.md)) | **Different:** Genie adds its best match when the request is clear. Decide later whether to change this |

## 3. Tone of voice

**Swiggy**
- Marketing is playful, full of puns, and fits the moment, such as chai on a rainy evening ([2021 interview](https://www.afaqs.com/news/profile/meet-shikha-gupta-the-creative-mind-behind-swiggys-funky-puns-emailers-social-content)).
- For AI assistants the words are short and literal: just confirm what changed ([source](https://mcp.swiggy.com/builders/docs/reference/food/update_food_cart.md)).
- If a dish isn't there, say so first, then offer another ([source](https://mcp.swiggy.com/builders/docs/reference/food/search_menu.md)).

**For us**
- Reply in this order: what changed, the new total, the next choice.
- Be playful in the greeting, the empty cart and while waiting. Nowhere else.
- A joke is always followed by a plain line that makes sense without it.

## 4. Animation

**Swiggy** ([a Swiggy designer's case study](https://contra.com/p/WcRlLgZF-motion-design-system-at-swiggy))
- 100 to 300 milliseconds: small things are fastest, large things slowest.
- Things slow down as they arrive (ease-out) and speed up as they leave (ease-in).
- Leaving is faster than arriving. Error animations take half the time.
- For the live order status on the lock screen, animations were planned and then dropped for still pictures ([source](https://medium.com/swiggydesign/designing-with-constraints-live-activity-and-dynamic-island-71271c454bcb), preview).

**For us**
- New message: 120 to 180 ms. Cart number: about 100 ms.
- One small celebration, only after the order is really placed.
- The order tracker must make sense as a still picture.
- No movement for people who turn animations off on their device.

## 5. Easy for everyone

**Swiggy** ([accessibility work, 2022](https://www.prosus.com/news-insights/2022/designing-the-swiggy-app-to-be-truly-accessible-part-1))
- Read out only the key details, not everything.
- Menu categories start closed.
- One tap to the cart after adding a dish.
- Their test question: would my mother understand this?

**For us**
- Every picture has a name in text, and the keyboard focus is always visible.
- Veg and non-veg are shown in words as well as colour.

## 6. What people complain about

- **Fees:** ₹17.58 platform fee since March 2026 ([Entrackr](https://entrackr.com/news/swiggy-follows-zomato-hikes-platform-fee-by-17-to-rs-1758-11258272), preview).
- **Hidden charges:** met by 68% in a survey about food apps in general ([Outlook Business, 2024](https://www.outlookbusiness.com/news/hidden-fees-affect-68-of-food-delivery-app-users-says-survey)).
- **Late delivery:** 69% in the same survey said food took longer than promised.
- **Too much on the home screen:** only older or minor sources say this.

**For us:** one price from the start, honest delivery times, and one job per screen.

## 7. Screens, cards, veg marks, cart and tracking

**Swiggy** (sizes were measured on its desktop website on 26 December 2026; the mobile app may differ)

Home page order: where am I, search, what am I craving, which restaurant ([source](https://www.swiggy.com/restaurants)).

| Part | How it looks |
|---|---|
| [Dish card](https://www.swiggy.com/menu/42906) | Text on the left: veg mark, name, price, rating, description. Picture on the right, 156 × 144, corners 12 |
| ADD button | White with green text, 120 × 40, corners 8. Hangs over the bottom edge of the picture |
| After tapping ADD | The same button becomes "− 1 +", without changing size |
| [Restaurant card](https://www.swiggy.com/restaurants) | Wide picture, corners 16, no shadow. Below: name, "4.2 • 20-25 mins", cuisines, area |
| [Cart bar](https://www.swiggy.com/menu/2535) | Green bar at the bottom: "1 item added" on the left, "View Cart" on the right |
| [Another restaurant](https://www.swiggy.com/menu/609780) | A box asks "Items already in cart", with "No" and "Yes, start afresh" |
| Empty and error screens | A short title, one plain sentence, one button |

- Corners: 8 for buttons, 12 for pictures, 16 for cards, 24 for pop-ups. Shadows are very faint.
- One almost-black text colour, in lighter strengths for less important text.
- Order tracking goes through clear stages: received, confirmed, picked up, delivered ([wording from the website's code](https://www.swiggy.com/checkout), not seen on screen).

**Veg marks: the food regulator's rule** ([FSSAI, labelling rules](https://www.fssai.gov.in/docs/food-law/regulations/Comp_Labelling_Display_Version_IX_04_12_2026.pdf))
- Veg: a green **circle** in a green square.
- Non-veg: a brown **triangle** in a brown square.
- Egg counts as non-veg and has no mark of its own in this rule. Swiggy shows an orange egg.
- Swiggy uses the same shapes, but its non-veg mark is red-pink, not brown.

**For us**

![Dish card with notes](design/dish-card.svg)

![The Add button becomes minus, one, plus](design/add-button.svg)

![Veg and non-veg marks](design/veg-marks.svg)

![Changing restaurant](design/switch-restaurant.svg)

![Order tracking](design/order-tracking.svg)

- Same card layout: text on the left, picture on the right, Add button over the picture's edge.
- After adding, the button becomes "− 1 +" in place.
- Regulator's shapes, with real brown for non-veg, and the word next to the mark.
- When switching restaurant, name both restaurants and say what will be removed.
- A darker green than Swiggy's: white text on theirs is only about 3.1 to 1.
- Corners 8, 12, 16 and 24. Spacing 4, 8, 12, 16, 24 and 32.

## 8. Icons, pictures and characters

**Swiggy**

| Part | What it does |
|---|---|
| Small icons ([seen on Google Play](https://play.google.com/store/apps/details?id=in.swiggy.android)) | Thin grey outlines with round ends. The selected one is solid orange, with a bold name and a short line on top |
| Service icons (same source) | Small, shiny 3D objects: a burger, a basket, a dish cover, a disco ball |
| Food categories (same source) | Cut-out food photos with a one-word name below |
| Order status | A 3D delivery partner: big body, small head, orange clothes, on a scooter ([designer's page](https://contra.com/p/sZXRlbes-live-activity-and-dynamic-island)) |
| Older pictures | Flat people in a tinted circle, with faint line drawings behind ([designer's page](https://dribbble.com/shots/14028533-Delivery-and-Meal-Ratings-Illustrations-Swiggy)) |

- **We found no official cartoon mascot.** "Gulab Jamun Uncle" is a real actor from its ads ([source](https://www.socialsamosa.com/brand-saga/brand-saga-swiggy-marketing-8422160)).
- Pages are white with one strong accent. Only the top of the page changes colour, with the campaign.

**For us**

![Our tab icons: thin grey outlines, and filled with a bold name when selected](design/icons.svg)

- One set of simple outline icons, filled when selected, always with a name.
- A mascot of our own: we found none at Swiggy, so this is where we can stand out.
- Drawn food pictures with a name below, because the dataset has no photos.
- One main object in each picture, and everyday Indian food and things.
- Not used: Swiggy's logo and pin, its orange rider, its icons and its artwork.

## 9. Food delivery apps in general

What research and official advice say, beyond Swiggy.

| Rule | Why | For us |
|---|---|---|
| Show delivery time as a range of 10 to 20 minutes | People rated ranges above a single time, but not very wide ones ([Chicago Booth](https://www.chicagobooth.edu/review/late-deliveries-annoy-customers-dont-have-to)) | We show "about 19 minutes". A range is worth trying |
| Show the full total early | 40% name extra costs as a reason for leaving a cart ([Baymard](https://baymard.com/blog/cart-abandonment-rate), US, all shopping) | Our cart always shows the total, with no extra fees |
| End with a summary the user can check and correct | Accessibility rule for payments ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html)) | The order slip, before "Yes, place the order" |
| Block double orders | One unique key for each try ([Stripe](https://docs.stripe.com/api/idempotent_requests)) | Each confirmation ID works once |
| Start with 2 or 3 choices | Two did best in a large shopping test in China ([UCLA](https://anderson-review.ucla.edu/as-few-as-three-options-can-be-too-many-for-online-shoppers)), not a food test | Genie names its best one or two; the cards show up to 6 |
| Show allergens in words, before ordering | UK official advice ([Food Standards Agency](https://www.gov.uk/government/publications/allergen-information-for-non-prepacked-foods-best-practice/allergen-information-for-non-prepacked-foods-best-practice)) | Say "no peanut listed", never "safe" |
| When something will be lost, say what, and name the buttons by result | Expert advice ([Nielsen Norman Group](https://www.nngroup.com/articles/confirmation-dialog/)) | No question: the note says what was removed, and its button is "Undo" |
| Add nothing by default and invent no hurry | India's dark pattern guidelines ([law firm summary](https://www.barandbench.com/law-firms/view-point/ccpa-steps-in-to-curb-dark-patterns)) | No tips, no "only 2 left" |
| Make buttons 48 pixels high, 8 apart | Google's advice ([web.dev](https://web.dev/articles/accessible-tap-targets)); the minimum is 24 ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)) | Check every button on a phone |
| Keep past orders and diet filters close | Missing in several of the 8 food services reviewed ([Baymard, 2026](https://baymard.com/blog/food-delivery-and-takeout-ux-benchmark-2026)) | Orders sit next to the chat; the diet always applies |

**Pixel art:** we found no study of pixel fonts in apps. Our decision is to use pixels for pictures,
and a clean font for everything people read.

## What we couldn't find

- A published Swiggy design system. The sizes above were measured on its website.
- The names of the tabs at the bottom of the mobile app.
- The exact layout of the order tracking screen.
- Reliable information about vibration or loading screens.
- Studies from India about allergens, veg filters or ordering by chat.
