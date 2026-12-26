import { useEffect, useRef, useState } from "react";

import { useLoad } from "../../hooks/useLoad";
import { getListKey, useStore } from "../../store/store";
import { Loading, RestaurantSkeletons } from "../shared/Skeleton";
import { RestaurantCard } from "./RestaurantCard";

const LOAD_EARLY = "400px"; // ask for more before the user reaches the end

type Props = {
  filters: Record<string, string>;
  search: string; // the part of the address that opened this list
};

// Loads a few restaurants, and the next ones when you scroll to the end.
// RestaurantsPage gives it a new key for a new search, so it always starts again.
export function RestaurantList({ filters, search }: Props) {
  const list = useStore((store) => store.lists[getListKey(filters)]); // undefined = loading
  const foodVersion = useStore((store) => store.foodVersion);
  const openList = useStore((store) => store.openList);
  const loadMore = useStore((store) => store.loadMore);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const { error, retry } = useLoad(() => openList(filters), [foodVersion]);
  const [moreError, setMoreError] = useState("");
  const moreButton = useRef<HTMLButtonElement>(null);

  const isFirstLoad = !list && !error;
  const hasMore = list !== undefined && list.restaurants.length < list.total;
  const showMoreButton = hasMore && !isLoadingMore && !moreError;

  async function showMore() {
    setMoreError("");
    setIsLoadingMore(true);
    await loadMore(filters).catch((problem: Error) => setMoreError(problem.message));
    setIsLoadingMore(false);
  }

  // Press the "Show more" button by itself when it comes near the screen.
  useEffect(() => {
    const button = moreButton.current;
    if (!button) return;
    const watcher = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && showMore(),
      { root: button.closest(".tab-page"), rootMargin: LOAD_EARLY },
    );
    watcher.observe(button);
    return () => watcher.disconnect();
  }, [showMoreButton]);

  return (
    <>
      {isFirstLoad && <Loading text="Looking for food near you" />}
      <div role="status">
        {list?.corrected && <p>Showing results for: {list.corrected}</p>}
        <p>{list && (list.message ?? describe(list.total))}</p>
      </div>
      <ul className="shops">
        {list?.restaurants.map((result) => (
          <li key={result.restaurant.id}>
            <RestaurantCard result={result} search={search} />
          </li>
        ))}
      </ul>
      {showMoreButton && (
        <button ref={moreButton} className="more" onClick={showMore}>
          Show more restaurants
        </button>
      )}
      {isFirstLoad && <RestaurantSkeletons count={6} />}
      {isLoadingMore && (
        <>
          <RestaurantSkeletons count={3} />
          <Loading text="Loading more restaurants" />
        </>
      )}
      {(error || moreError) && (
        <div className="more" role="alert">
          <p className="error">{error || moreError}</p>
          <button onClick={error ? retry : showMore}>Try again</button>
        </div>
      )}
    </>
  );
}

function describe(count: number): string {
  return count === 1 ? "1 restaurant" : `${count} restaurants`;
}
