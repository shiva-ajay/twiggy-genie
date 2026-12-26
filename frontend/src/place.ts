import { useEffect, useState } from "react";

// Which food page is open. It is kept in the address, after the #:
//   (nothing)                      the start page
//   #dish=Dosa                     restaurants that serve dosa
//   #dish=Dosa&restaurant=R085     the menu of one of them
// So the browser's Back button works, and a page can be opened again with its link.

export function usePlace(): string {
  const [place, setPlace] = useState(location.hash.slice(1));
  useEffect(() => {
    const update = () => setPlace(location.hash.slice(1));
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return place;
}

// "dish=Dosa&restaurant=R085" -> { search: "dish=Dosa", restaurantId: "R085" }
export function readPlace(place: string) {
  const parts = new URLSearchParams(place);
  const restaurantId = parts.get("restaurant");
  parts.delete("restaurant");
  return { search: parts.toString(), restaurantId };
}
