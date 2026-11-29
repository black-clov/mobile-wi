'use client';

import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n';
import { Empty } from './states';
import { Button } from './ui/button';
import { cn } from './ui/cn';
import { Table, Td, Th, Tr } from './ui/table';

/** List table on TanStack Table with optional row links and cursor "Load more" (section 9 pagination). */
export function DataTable<T>({
  data,
  columns,
  rowHref,
  hasMore,
  onLoadMore,
  loadingMore,
  empty,
  getRowId,
}: {
  data: T[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- TanStack column value types vary per column
  columns: ColumnDef<T, any>[];
  rowHref?: (row: T) => string;
  hasMore?: boolean;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  empty?: string;
  getRowId?: (row: T) => string;
}) {
  const t = useT();
  const router = useRouter();
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel(), getRowId });
  if (!data.length) return <Empty>{empty}</Empty>;
  return (
    <div>
      <Table>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <Tr key={hg.id}>
              {hg.headers.map((h) => (
                <Th key={h.id}>
                  {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                </Th>
              ))}
            </Tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => {
            const href = rowHref?.(row.original);
            return (
              <Tr
                key={row.id}
                className={cn(href && 'cursor-pointer hover:bg-bg')}
                onClick={
                  href
                    ? (e) => {
                        if ((e.target as HTMLElement).closest('a,button,input,select')) return;
                        router.push(href);
                      }
                    : undefined
                }
              >
                {row.getVisibleCells().map((cell) => (
                  <Td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</Td>
                ))}
              </Tr>
            );
          })}
        </tbody>
      </Table>
      {hasMore && (
        <div className="flex justify-center border-t border-line p-4">
          <Button variant="secondary" size="sm" onClick={onLoadMore} loading={loadingMore}>
            {t('common.loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
