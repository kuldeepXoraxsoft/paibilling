import { useCallback, useMemo, useRef, useState } from "react";

const isEmpty = (v) => v === "" || v === "all" || v === undefined || v === null;

/**
 * One place for page / pageSize / search / filters of a server-paginated table.
 * Changing search, a filter or page size always resets to page 1
 * (every page currently repeats `setPage(1)` by hand).
 *
 * const t = useServerTable({ initialFilters: { status: "all" } });
 * <SearchInput onSearch={t.setSearch} />
 * <SelectInput value={t.filters.status} onChange={(e) => t.setFilter("status", e.target.value)} />
 * useEffect(() => { fetch(t.params) }, [t.params]);
 * <DataTable serverPagination {...t.tableProps} total={total} />
 *
 * `params` = { page, limit, search, ...filters } with empty / "all" values removed.
 * Map the names if an API expects different keys (query, pageSize ...).
 */
export function useServerTable({ initialPageSize = 10, initialFilters = {} } = {}) {
  const initialRef = useRef(initialFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const [search, setSearchState] = useState("");
  const [filters, setFilters] = useState(initialFilters);

  const setSearch = useCallback((value) => {
    setSearchState(value);
    setPage(1);
  }, []);

  const setFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  }, []);

  const setPageSize = useCallback((size) => {
    setPageSizeState(size);
    setPage(1);
  }, []);

  const reset = useCallback(() => {
    setSearchState("");
    setFilters(initialRef.current);
    setPage(1);
  }, []);

  const params = useMemo(() => {
    const out = { page, limit: pageSize };
    if (search) out.search = search;
    Object.entries(filters).forEach(([k, v]) => {
      if (!isEmpty(v)) out[k] = v;
    });
    return out;
  }, [page, pageSize, search, filters]);

  const hasActiveFilters = useMemo(
    () => Boolean(search) || Object.values(filters).some((v) => !isEmpty(v)),
    [search, filters],
  );

  return {
    page,
    pageSize,
    search,
    filters,
    params,
    hasActiveFilters,
    setPage,
    setPageSize,
    setSearch,
    setFilter,
    reset,
    tableProps: { page, pageSize, onPageChange: setPage, onPageSizeChange: setPageSize },
  };
}
