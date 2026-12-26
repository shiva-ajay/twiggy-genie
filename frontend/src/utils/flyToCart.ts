const FLY_MS = 500;

// A copy of the dish's picture flies in an arc to the cart. Only for the eyes: the dish is
// already in the cart when this starts.
export function flyToCart(dishId: string) {
  const picture = document.querySelector(`[data-dish="${CSS.escape(dishId)}"] img`);
  // The cart button, or the cart beside the chat. A hidden one has no size.
  const carts = [...document.querySelectorAll(".tab-cart, aside .cart")];
  const cart = carts.find((element) => element.getClientRects().length > 0);
  if (!picture || !cart) return;

  const from = picture.getBoundingClientRect();
  const to = cart.getBoundingClientRect();
  const x = to.left + Math.min(to.width, 60) / 2 - (from.left + from.width / 2);
  const y = to.top + Math.min(to.height, 60) / 2 - (from.top + from.height / 2);

  const copy = picture.cloneNode() as HTMLElement;
  copy.className = "flying";
  copy.style.cssText = `left: ${from.left}px; top: ${from.top}px; width: ${from.width}px`;
  document.body.append(copy);
  copy.animate(
    [
      { translate: "0 0", scale: 1, easing: "ease-out" },
      { translate: `${x * 0.4}px ${Math.min(y, 0) * 0.5 - 60}px`, scale: 0.9, easing: "ease-in" },
      { translate: `${x}px ${y}px`, scale: 0.2 },
    ],
    FLY_MS,
  ).onfinish = () => copy.remove();
}
