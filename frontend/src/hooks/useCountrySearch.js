import { fetchCountryCodes } from "../utils/api";
import { useAsyncSearch } from "./useAsyncSearch";

const LIMIT = 50;

/** Replaces the two duplicated useCountrySearch implementations. */
export function useCountrySearch(searchTerm, isActive = true) {
  const { options, loading } = useAsyncSearch(
    async (term) => {
      const res = await fetchCountryCodes({ search: term, limit: LIMIT });
      return Array.isArray(res?.countryCodes) ? res.countryCodes : [];
    },
    searchTerm,
    { enabled: isActive, minChars: 1, delay: 500 },
  );
  return { options, loading };
}
