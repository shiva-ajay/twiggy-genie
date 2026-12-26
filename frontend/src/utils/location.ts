// Finds the city that the user is in.

// The same city centres as in backend/app/services/eta_service.py.
const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};
export const CITIES = Object.keys(CITY_CENTERS);

// For a user who hasn't chosen a location yet.
export const DEFAULT_CITY = "Hyderabad";

// About 28 km. Farther than this from every centre, we don't deliver.
const MAX_DEGREES = 0.25;

// The city around this place, or undefined if there is none.
export function findCity(lat: number, lng: number): string | undefined {
  return CITIES.find((city) => {
    const center = CITY_CENTERS[city];
    return Math.hypot(lat - center.lat, lng - center.lng) < MAX_DEGREES;
  });
}

// Asks the browser, which asks the user for permission first.
export function getCurrentPlace(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => reject(new Error("We couldn't get your location. Choose your city instead.")),
      { timeout: 10000 },
    );
  });
}
