import { useEffect, useRef, useState } from "react";

import { searchRestaurants } from "../api";
import type { RestaurantResult } from "../types";
import { RestaurantCard } from "./RestaurantCard";
import { Loading, RestaurantSkeletons } from "./Skeleton";

const PAGE_SIZE = 6; // restaurants in one request
const LOAD_EARLY = "400px"; // ask for more before the user reaches the end

type Props = {
  filters: Record<string, string>;
  search: string; // the part of the address that opened this list
};

// Loads a few restaurants, and the next ones when you scroll to the end.
// RestaurantsPage gives it a new key for a new search, so it always starts empty.
export function RestaurantList({ filters, search }: Props) {
  const [restaurants, setRestaurants] = useState<RestaurantResult[]>([]);
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0); // how many we had when we asked for more
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const moreButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let isOld = false; // this list is gone, so ignore the answer
    const page = { limit: String(PAGE_SIZE), offset: String(offset) };
    searchRestaurants({ ...filters, ...page }).then(
      (found) => {
        if (isOld) return;
        setRestaurants((shown) => [...shown, ...found.restaurants]);
        setStatus(found.message ?? describe(found.total_restaurants));
        setHasMore(offset + found.restaurants.length < found.total_restaurants);
      },
      (problem: Error) => !isOld && setError(problem.message),
    );
    return () => {
      isOld = true;
    };
  }, [offset, tries]);

  function loadMore() {
    setHasMore(false); // until the answer says if there are more
    setOffset(restaurants.length);
  }

  // Press the "Show more" button by itself when it comes near the screen.
  useEffect(() => {
    const button = moreButton.current;
    if (!button) return;
    const watcher = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && loadMore(),
      { root: button.closest(".tab-page"), rootMargin: LOAD_EARLY },
    );
    watcher.observe(button);
    return () => watcher.disconnect();
  }, [hasMore]);

  // status is empty until the first answer. After that, offset catches up with the
  // restaurants we have only while the next ones are on their way.
  const isFirstLoad = status === "";
  const isLoading = !error && (isFirstLoad || (offset > 0 && offset === restaurants.length));
  return (
    <>
      {isFirstLoad && !error && <Loading text="Looking for food near you" />}
      <p role="status">{status}</p>
      <ul className="shops">
        {restaurants.map((result) => (
          <li key={result.restaurant.id}>
            <RestaurantCard result={result} search={search} />
          </li>
        ))}
      </ul>
      {hasMore && (
        <button ref={moreButton} className="more" onClick={loadMore}>
          Show more restaurants
        </button>
      )}
      {isLoading && <RestaurantSkeletons count={isFirstLoad ? PAGE_SIZE : 3} />}
      {isLoading && !isFirstLoad && <Loading text="Loading more restaurants" />}
      {error && (
        <div className="more" role="alert">
          <p className="error">{error}</p>
          <button
            onClick={() => {
              setError("");
              setTries(tries + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
    </>
  );
}

function describe(count: number): string {
  return count === 1 ? "1 restaurant" : `${count} restaurants`;
}
