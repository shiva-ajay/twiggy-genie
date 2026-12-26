// The 8 cuisines that the restaurants have, with a picture and a colour for each.
export const CUISINES = [
  { name: "Biryani", picture: "chicken-biryani", color: "#ffe08a", hot: true },
  { name: "South Indian", picture: "dosa", color: "#8fe0a8", hot: false },
  { name: "Chinese", picture: "noodles", color: "#ff9f8a", hot: true },
  { name: "North Indian", picture: "butter-chicken", color: "#9fd8ff", hot: true },
  { name: "Street Food", picture: "pani-puri", color: "#b9e769", hot: false },
  { name: "Seafood", picture: "crab", color: "#8ee6e0", hot: false },
  { name: "Healthy", picture: "paneer-salad", color: "#ffc27a", hot: false },
  { name: "Desserts", picture: "gulab-jamun", color: "#d3b8ff", hot: false },
];

export function getColor(cuisine: string): string {
  return CUISINES.find(({ name }) => name === cuisine)?.color ?? "#ffe08a";
}
