"use client";

/**
 * Resolves the browser's GPS position to a human-readable area name
 * ("Bandra West, Mumbai") entirely client-side via OpenStreetMap Nominatim.
 * Raw coordinates are only ever used in this function, in the browser --
 * they're never sent to or stored by our own server, only the resulting
 * place name is.
 */
export async function resolveCurrentArea(): Promise<string> {
  const position = await new Promise<GeolocationPosition>((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Location isn't supported on this device"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (err) => reject(mapGeoError(err)), {
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 5 * 60 * 1000,
    });
  });

  const { latitude, longitude } = position.coords;
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=14&addressdetails=1`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Couldn't figure out your area, try again");

  const data = (await res.json()) as { address?: Record<string, string>; display_name?: string };
  const address = data.address ?? {};
  const locality = address.suburb ?? address.neighbourhood ?? address.quarter ?? address.city_district ?? address.town ?? address.village;
  const city = address.city ?? address.county ?? address.state;

  if (locality && city && locality !== city) return `${locality}, ${city}`;
  if (locality) return locality;
  if (city) return city;
  if (data.display_name) return data.display_name.split(",").slice(0, 2).join(",").trim();
  throw new Error("Couldn't figure out your area, try again");
}

function mapGeoError(err: GeolocationPositionError): Error {
  if (err.code === err.PERMISSION_DENIED) {
    return new Error("Location permission denied -- allow it to join a game near you");
  }
  return new Error("Couldn't get your location, try again");
}
