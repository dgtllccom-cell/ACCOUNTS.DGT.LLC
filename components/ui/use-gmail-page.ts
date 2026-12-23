"use client";

import { useEffect, useMemo, useState } from "react";

/** Client-side slicing for the Gmail pager (zero-based page, 25/50/100 rows). Design only. */
export function useGmailPage<T>(rows: T[], initialSize = 25) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(initialSize);
  const total = rows.length;
  useEffect(() => {
    const last = Math.max(0, Math.ceil(total / pageSize) - 1);
    if (page > last) setPage(last);
  }, [total, pageSize, page]);
  const pageRows = useMemo(() => rows.slice(page * pageSize, page * pageSize + pageSize), [rows, page, pageSize]);
  return {
    pageRows,
    pager: {
      page,
      pageSize,
      onPageChange: setPage,
      onPageSizeChange: (n: number) => {
        setPageSize(n);
        setPage(0);
      },
    },
  };
}
