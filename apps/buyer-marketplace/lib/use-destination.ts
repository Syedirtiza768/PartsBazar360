"use client";

import { useCallback, useEffect, useState } from "react";
import { useCurrency } from "./currency-context";
import { onShippingCountryChange, resolveShippingCountry, setShippingCountry } from "./shipping-destination";

/**
 * Where the order goes: one value for the header, product page, cart and
 * checkout. Changing it in one place changes it everywhere on the page.
 */
export function useDestination() {
  const { detectedCountry, ready: currencyReady } = useCurrency();
  const [destination, setState] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!currencyReady) return;
    setState(resolveShippingCountry(detectedCountry));
    setReady(true);
    return onShippingCountryChange(setState);
  }, [currencyReady, detectedCountry]);

  const setDestination = useCallback((country: string) => {
    setState(country);
    setShippingCountry(country);
  }, []);

  return { destination, ready, setDestination };
}
